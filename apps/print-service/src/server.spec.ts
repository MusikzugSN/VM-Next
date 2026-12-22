import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Server } from 'node:http';

import { printJobListSchema, printJobSchema, type Printer } from '@vm-web/shared';

import { loadConfig, normalizeOrigin } from './config';
import { DownloadError } from './downloader';
import { aggregateStatus, JobService, type Download } from './jobs';
import type { BackendJobState, BackendPrintOptions, PrinterBackend } from './printer-backend';
import { createPrintServer, isPdf } from './server';
import { UpdateError, type Updater } from './updater';

const ORIGIN = 'https://noten.example.org';
const PDF = new TextEncoder().encode('%PDF-1.7\n%test\n');

class FakeBackend implements PrinterBackend {
  readonly printers: Printer[] = [
    { id: 'hp', name: 'HP LaserJet', isDefault: true },
    { id: 'brother', name: 'Brother', isDefault: false },
  ];
  readonly submitted: BackendPrintOptions[] = [];
  readonly cancelled: string[] = [];
  readonly states = new Map<string, BackendJobState>();

  async listPrinters() {
    return this.printers;
  }
  async submit(_file: string, options: BackendPrintOptions) {
    this.submitted.push(options);
    const backendId = `job-${this.submitted.length}`;
    this.states.set(backendId, { status: 'waiting', printedPages: null, error: null });
    return { backendId, printerId: options.printerId ?? 'hp' };
  }
  async state(backendId: string) {
    return this.states.get(backendId) ?? { status: 'failed' as const, printedPages: null, error: 'weg' };
  }
  async cancel(backendId: string) {
    this.cancelled.push(backendId);
  }
}

describe('print service HTTP interface', () => {
  let dir: string;
  let server: Server;
  let base: string;
  let backend: FakeBackend;
  let updates: string[];
  let restarts: number;
  let updateError: UpdateError | null;
  let jobs: JobService;
  let downloads: string[];
  let failIndex: number | null;

  beforeEach(async () => {
    updates = [];
    restarts = 0;
    updateError = null;
    const updater: Updater = {
      update: async (version) => {
        if (updateError) throw updateError;
        updates.push(version);
      },
    };
    dir = await mkdtemp(join(tmpdir(), 'vmweb-print-'));
    backend = new FakeBackend();
    downloads = [];
    failIndex = null;
    const download: Download = async (url, target) => {
      downloads.push(url);
      if (failIndex !== null && url.endsWith(`/${failIndex}`)) throw new DownloadError('download-failed', 'VM-Web antwortet mit 404.');
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, PDF);
      return { sides: url.endsWith('/1') ? 'two-sided-short-edge' : 'one-sided', media: 'A4', bytes: PDF.byteLength };
    };
    jobs = new JobService(backend, dir, 30, { download });
    server = createPrintServer({
      config: { allowedOrigin: ORIGIN, maxPdfBytes: 1024 },
      backend,
      jobs,
      version: '1.0.0',
      updater,
      restart: () => restarts++,
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  const call = (path: string, init: RequestInit = {}, origin: string | null = ORIGIN) =>
    fetch(base + path, { ...init, headers: { ...(origin ? { Origin: origin } : {}), ...(init.headers as Record<string, string>) } });

  const job = (meta: Record<string, unknown> = {}, pdf: Uint8Array<ArrayBuffer> = PDF) => {
    const form = new FormData();
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), 'druck.pdf');
    form.append(
      'meta',
      JSON.stringify({
        contract: 1,
        source: { kind: 'folder', title: 'Marschbuch', voices: ['Trompete 1 in B'] },
        printerId: null,
        pages: 34,
        duplex: true,
        copies: 1,
        ...meta,
      }),
    );
    return call('/jobs', { method: 'POST', body: form });
  };

  it('accepts only the configured origin (D-4)', async () => {
    expect((await call('/status', {}, 'https://evil.example')).status).toBe(403);
    expect((await call('/status', {}, null)).status).toBe(403);
    const ok = await call('/status');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(await ok.json()).toEqual({ version: '1.0.0', contracts: [1, 2], printers: backend.printers });
  });

  it('answers the CORS and Private Network Access preflight', async () => {
    const res = await call('/jobs', {
      method: 'OPTIONS',
      headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true' },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-private-network')).toBe('true');
    expect(res.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('prints a job and reports its states in the history (D-5)', async () => {
    const created = printJobSchema.parse(await (await job()).json());
    expect(created).toMatchObject({ status: 'waiting', pages: 34, printer: { id: 'hp', name: 'HP LaserJet' } });
    expect(backend.submitted[0]).toEqual({ printerId: null, sides: 'two-sided-long-edge', media: 'A4', copies: 1, title: 'Marschbuch' });

    backend.states.set('job-1', { status: 'printing', printedPages: null, error: null });
    let list = printJobListSchema.parse(await (await call('/jobs')).json());
    expect(list.items.map((j) => j.status)).toEqual(['printing']);

    backend.states.set('job-1', { status: 'done', printedPages: null, error: null });
    list = printJobListSchema.parse(await (await call('/jobs')).json());
    expect(list.items[0].status).toBe('done');

    const again = await call(`/jobs/${created.id}/retry`, { method: 'POST' });
    expect(again.status).toBe(201);
    expect((await (await call('/jobs')).json()).items).toHaveLength(2);
  });

  it('cancels a waiting job', async () => {
    const created = printJobSchema.parse(await (await job({ printerId: 'brother' })).json());
    const res = await call(`/jobs/${created.id}/cancel`, { method: 'POST' });
    expect(printJobSchema.parse(await res.json()).status).toBe('cancelled');
    expect(backend.cancelled).toEqual(['job-1']);
  });

  it('refuses invalid jobs', async () => {
    expect((await (await job({ printerId: 'unknown' })).json()).code).toBe('printer-not-found');
    expect((await (await job({ contract: 99 })).json()).code).toBe('contract-unsupported');
    expect((await (await job({ pages: 0 })).json()).code).toBe('invalid-job');
    expect((await job({}, new TextEncoder().encode('no pdf'))).status).toBe(400);
    expect((await job({}, new Uint8Array(4096))).status).toBe(413);
    expect((await call('/jobs/unknown/cancel', { method: 'POST' })).status).toBe(404);
  });

  it('keeps the history across restarts', async () => {
    await job();
    const reopened = new JobService(backend, dir, 30);
    expect(await reopened.list()).toHaveLength(1);
  });

  it('runs overlapping prints and polls one after another, so jobs.json stays intact (D-5)', async () => {
    const order: string[] = [];
    const slow = new (class extends FakeBackend {
      override async listPrinters() {
        order.push('enter');
        await new Promise((resolve) => setTimeout(resolve, 10));
        order.push('leave');
        return this.printers;
      }
    })();
    const slowJobs = new JobService(slow, dir, 30);
    const meta = { contract: 1 as const, source: { kind: 'folder' as const, title: 'Marschbuch', voices: [] }, printerId: null, pages: 2, duplex: true, copies: 1 };
    await Promise.all([slowJobs.submit(PDF, meta), slowJobs.list(), slowJobs.submit(PDF, meta), slowJobs.list(), slowJobs.submit(PDF, meta)]);
    expect(order).toEqual(['enter', 'leave', 'enter', 'leave', 'enter', 'leave']);
    const reopened = new JobService(backend, dir, 30);
    expect(await reopened.list()).toHaveLength(3);
  });

  const TOKEN = 'A'.repeat(43);
  const documentsJob = (body: Record<string, unknown> = {}) =>
    call('/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contract: 2,
        token: TOKEN,
        source: { kind: 'folder', title: 'Marschbuch', voices: ['Trompete 1 in B'] },
        printerId: null,
        documents: [
          { index: 0, title: 'Alte Kameraden', pages: 1, copies: 1 },
          { index: 1, title: 'Böhmischer Traum', pages: 2, copies: 1 },
        ],
        ...body,
      }),
    });

  it('loads every piece from VM-Web and prints it as its own job (D-3, contract 2)', async () => {
    const res = await documentsJob();
    expect(res.status).toBe(201);
    expect(printJobSchema.parse(await res.json())).toMatchObject({ status: 'waiting', pages: 3, parts: { total: 2, done: 0, failed: 0 } });
    await jobs.idle();
    expect(downloads).toEqual([0, 1].map((i) => `${ORIGIN}/internal/v1/print/print-job/${TOKEN}/documents/${i}`));
    expect(backend.submitted).toEqual([
      { printerId: null, sides: 'one-sided', media: 'A4', copies: 1, title: 'Marschbuch – Alte Kameraden' },
      { printerId: 'hp', sides: 'two-sided-short-edge', media: 'A4', copies: 1, title: 'Marschbuch – Böhmischer Traum' },
    ]);

    backend.states.set('job-1', { status: 'done', printedPages: null, error: null });
    let [listed] = printJobListSchema.parse(await (await call('/jobs')).json()).items;
    expect(listed).toMatchObject({ status: 'printing', parts: { total: 2, done: 1, failed: 0 } });

    backend.states.set('job-2', { status: 'done', printedPages: null, error: null });
    [listed] = printJobListSchema.parse(await (await call('/jobs')).json()).items;
    expect(listed).toMatchObject({ status: 'done', parts: { total: 2, done: 2, failed: 0 } });

    expect((await call(`/jobs/${listed.id}/retry`, { method: 'POST' })).status).toBe(201);
    expect(backend.submitted).toHaveLength(4);
  });

  it('marks a piece failed when its download fails and prints the others', async () => {
    failIndex = 0;
    await documentsJob();
    await jobs.idle();
    expect(backend.submitted.map((s) => s.title)).toEqual(['Marschbuch – Böhmischer Traum']);
    const [listed] = printJobListSchema.parse(await (await call('/jobs')).json()).items;
    expect(listed).toMatchObject({ status: 'printing', error: 'VM-Web antwortet mit 404.', parts: { total: 2, failed: 1 } });
  });

  it('cancels every piece of a job', async () => {
    const created = printJobSchema.parse(await (await documentsJob()).json());
    await jobs.idle();
    const cancelled = printJobSchema.parse(await (await call(`/jobs/${created.id}/cancel`, { method: 'POST' })).json());
    expect(cancelled.status).toBe('cancelled');
    expect(backend.cancelled).toEqual(['job-1', 'job-2']);
  });

  it('refuses invalid contract 2 jobs', async () => {
    expect((await (await documentsJob({ token: 'kurz' })).json()).code).toBe('invalid-job');
    expect((await (await documentsJob({ contract: 3 })).json()).code).toBe('contract-unsupported');
    expect((await (await documentsJob({ printerId: 'unknown' })).json()).code).toBe('printer-not-found');
    expect(downloads).toEqual([]);
  });

  const update = (body: unknown) =>
    call('/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  it('updates itself and restarts after answering', async () => {
    const response = await update({ version: '1.2.0' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ version: '1.2.0' });
    expect(updates).toEqual(['1.2.0']);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(restarts).toBe(1);
  });

  it('refuses updates without a release version and does not restart on errors', async () => {
    expect((await (await update({ version: '1.2.0-dev' })).json()).code).toBe('update-invalid-version');
    expect((await (await update({})).json()).code).toBe('update-invalid-version');
    updateError = new UpdateError(502, 'update-failed', 'weg');
    const failed = await update({ version: '1.2.0' });
    expect(failed.status).toBe(502);
    expect((await failed.json()).code).toBe('update-failed');
    expect(updates).toEqual([]);
    expect(restarts).toBe(0);
  });

  it('accepts updates only from the configured origin', async () => {
    const response = await call('/update', { method: 'POST', body: JSON.stringify({ version: '1.2.0' }) }, 'https://evil.example');
    expect(response.status).toBe(403);
    expect(updates).toEqual([]);
  });
});

describe('restart during a contract 2 job', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'vmweb-print-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const part = (index: number, fields: { status: string; pdfFile: string | null; backendId: string | null }) => ({
    index,
    title: `Stück ${index}`,
    pages: 1,
    copies: 1,
    sides: 'one-sided',
    media: 'A4',
    error: null,
    ...fields,
  });

  const stored = (contract: 1 | 2, parts: ReturnType<typeof part>[]) => ({
    id: 'job-before-restart',
    contract,
    source: { kind: 'folder', title: 'Marschbuch', voices: [] },
    printer: { id: 'hp', name: 'HP LaserJet' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    parts,
  });

  const reopen = async (job: ReturnType<typeof stored>, backend = new FakeBackend()) => {
    await writeFile(join(dir, 'jobs.json'), JSON.stringify([job]));
    const service = new JobService(backend, dir, 30);
    const [listed] = await service.list();
    const [persisted] = JSON.parse(await readFile(join(dir, 'jobs.json'), 'utf8'));
    return { listed, persisted };
  };

  it.each([
    { case: 'not downloaded yet', pdfFile: null, backendId: null },
    { case: 'downloaded, not sent to the printer', pdfFile: '/tmp/0.pdf', backendId: null },
  ])('marks a waiting piece that was $case as failed', async ({ pdfFile, backendId }) => {
    const { listed, persisted } = await reopen(stored(2, [part(0, { status: 'waiting', pdfFile, backendId })]));
    expect(listed).toMatchObject({ status: 'failed', error: 'Der Druckservice wurde neu gestartet, bevor das Stück gedruckt war.', parts: { total: 1, done: 0, failed: 1 } });
    expect(persisted.parts[0].status).toBe('failed');
  });

  it('marks a printing piece without a printer job as failed', async () => {
    const { listed } = await reopen(stored(2, [part(0, { status: 'printing', pdfFile: '/tmp/0.pdf', backendId: null })]));
    expect(listed).toMatchObject({ status: 'failed', parts: { failed: 1 } });
  });

  it('keeps pieces that already reached the printer and finished pieces', async () => {
    const backend = new FakeBackend();
    backend.states.set('job-7', { status: 'printing', printedPages: null, error: null });
    const { listed } = await reopen(
      stored(2, [
        part(0, { status: 'done', pdfFile: '/tmp/0.pdf', backendId: 'job-6' }),
        part(1, { status: 'waiting', pdfFile: '/tmp/1.pdf', backendId: 'job-7' }),
        part(2, { status: 'cancelled', pdfFile: null, backendId: null }),
      ]),
      backend,
    );
    expect(listed).toMatchObject({ status: 'printing', error: null, parts: { total: 3, done: 1, failed: 0 } });
  });
});

describe('aggregateStatus', () => {
  const of = (...statuses: ('waiting' | 'printing' | 'done' | 'failed' | 'cancelled')[]) => aggregateStatus(statuses.map((status) => ({ status })));
  it('sums up the pieces of a job', () => {
    expect(of('waiting', 'waiting')).toBe('waiting');
    expect(of('done', 'waiting')).toBe('printing');
    expect(of('printing', 'failed')).toBe('printing');
    expect(of('done', 'failed')).toBe('failed');
    expect(of('done', 'cancelled')).toBe('cancelled');
    expect(of('done', 'done')).toBe('done');
  });
});

describe('configuration', () => {
  it('normalizes the origin and needs one', () => {
    expect(normalizeOrigin('https://Noten.Example.org/')).toBe('https://noten.example.org');
    expect(loadConfig({ VMWEB_PRINT_ORIGIN: 'https://a.example/x', XDG_CONFIG_HOME: '/nowhere' }, '/home/x').allowedOrigin).toBe('https://a.example');
    expect(() => loadConfig({ XDG_CONFIG_HOME: '/nowhere' }, '/home/x')).toThrow(/VM-Web-Adresse/);
  });

  it('recognizes PDFs', () => {
    expect(isPdf(PDF)).toBe(true);
    expect(isPdf(new TextEncoder().encode('<html>'))).toBe(false);
  });
});
