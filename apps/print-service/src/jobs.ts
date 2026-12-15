import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrintJob, PrintJobMetaV1, PrintJobRequestV2, PrintJobSource, PrintJobStatus, PrintMedia, PrintSides } from '@vm-web/shared';

import { DownloadError, downloadPdf, type DownloadedPdf } from './downloader';
import type { PrinterBackend } from './printer-backend';

export interface StoredPart {
  index: number;
  title: string;
  pages: number;
  copies: number;
  pdfFile: string | null;
  sides: PrintSides;
  media: PrintMedia;
  backendId: string | null;
  status: PrintJobStatus;
  error: string | null;
}

export interface StoredJob {
  id: string;
  contract: 1 | 2;
  source: PrintJobSource;
  printer: { id: string; name: string };
  createdAt: string;
  updatedAt: string;
  parts: StoredPart[];
}

interface LegacyStoredJob extends PrintJob {
  backendId: string | null;
  pdfFile: string;
  duplex: boolean;
  copies: number;
}

export class JobError extends Error {
  constructor(
    readonly code: 'invalid-job' | 'printer-not-found' | 'job-not-found' | 'internal-error',
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export type Download = (url: string, target: string) => Promise<DownloadedPdf>;

export interface JobServiceDeps {
  now?: () => Date;
  download?: Download;
  maxPdfBytes?: number;
}

const DAY_MS = 86_400_000;
const OPEN: readonly PrintJobStatus[] = ['waiting', 'printing'];
const INTERRUPTED = 'Der Druckservice wurde neu gestartet, bevor das Stück gedruckt war.';

export function aggregateStatus(parts: readonly Pick<StoredPart, 'status'>[]): PrintJobStatus {
  const statuses = parts.map((p) => p.status);
  if (statuses.includes('printing')) return 'printing';
  if (statuses.includes('waiting')) return statuses.every((s) => s === 'waiting') ? 'waiting' : 'printing';
  if (statuses.includes('failed')) return 'failed';
  if (statuses.includes('cancelled')) return 'cancelled';
  return 'done';
}

export class JobService {
  private jobs: StoredJob[] = [];
  private loaded = false;
  private chain: Promise<unknown> = Promise.resolve();
  private readonly now: () => Date;
  private readonly download: Download;
  private readonly running = new Set<Promise<void>>();

  constructor(
    private readonly backend: PrinterBackend,
    private readonly dataDir: string,
    private readonly retentionDays: number,
    deps: JobServiceDeps = {},
  ) {
    this.now = deps.now ?? (() => new Date());
    const maxBytes = deps.maxPdfBytes ?? 200 * 1024 * 1024;
    this.download = deps.download ?? ((url, target) => downloadPdf(url, target, { maxBytes }));
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.chain.then(work, work);
    this.chain = run.catch(() => undefined);
    return run;
  }

  startDailyPurge(): NodeJS.Timeout {
    return setInterval(() => void this.serial(async () => {
      await this.load();
      await this.purge();
    }).catch(() => undefined), DAY_MS).unref();
  }

  async idle(): Promise<void> {
    while (this.running.size) await Promise.all([...this.running]);
  }

  async list(): Promise<PrintJob[]> {
    return this.serial(async () => {
      await this.load();
      await this.refresh();
      return this.jobs.map(toPublic);
    });
  }

  async submit(pdf: Uint8Array, meta: PrintJobMetaV1): Promise<PrintJob> {
    return this.serial(async () => {
      await this.load();
      const printers = await this.checkedPrinters(meta.printerId);
      const id = randomUUID();
      const pdfFile = join(this.dataDir, 'pdf', `${id}.pdf`);
      await mkdir(join(this.dataDir, 'pdf'), { recursive: true });
      await writeFile(pdfFile, pdf);
      const job = this.create(id, 1, meta.source, meta.printerId, [
        { index: 0, title: meta.source.title, pages: meta.pages, copies: meta.copies, pdfFile, sides: meta.duplex ? 'two-sided-long-edge' : 'one-sided', media: 'A4' },
      ]);
      await this.printPart(job, job.parts[0], printers);
      this.jobs.unshift(job);
      await this.save();
      return toPublic(job);
    });
  }

  async submitDocuments(request: PrintJobRequestV2, documentUrl: (index: number) => string): Promise<PrintJob> {
    const job = await this.serial(async () => {
      await this.load();
      await this.checkedPrinters(request.printerId);
      const id = randomUUID();
      const created = this.create(
        id,
        2,
        request.source,
        request.printerId,
        request.documents.map((d) => ({ index: d.index, title: d.title, pages: d.pages, copies: d.copies, pdfFile: null, sides: 'one-sided', media: 'A4' })),
      );
      this.jobs.unshift(created);
      await this.save();
      return created;
    });
    this.track(this.fetchAndPrint(job.id, documentUrl));
    return toPublic(job);
  }

  async cancel(jobId: string): Promise<PrintJob> {
    return this.serial(async () => {
      await this.load();
      const job = this.find(jobId);
      let changed = false;
      for (const part of job.parts) {
        if (!OPEN.includes(part.status)) continue;
        if (part.backendId) await this.backend.cancel(part.backendId).catch(() => undefined);
        Object.assign(part, { status: 'cancelled', error: null });
        changed = true;
      }
      if (changed) {
        this.touch(job);
        await this.save();
      }
      return toPublic(job);
    });
  }

  async retry(jobId: string): Promise<PrintJob> {
    return this.serial(async () => {
      await this.load();
      const old = this.find(jobId);
      const reusable = old.parts.filter((p) => p.pdfFile);
      if (!reusable.length) throw new JobError('invalid-job', 'Für diesen Auftrag ist keine Datei mehr da. Drucke ihn neu aus VM-Web.');
      const printers = await this.backend.listPrinters();
      const printerId = printers.some((p) => p.id === old.printer.id) ? old.printer.id : null;
      const job = this.create(
        randomUUID(),
        old.contract,
        old.source,
        printerId,
        reusable.map((p) => ({ index: p.index, title: p.title, pages: p.pages, copies: p.copies, pdfFile: p.pdfFile, sides: p.sides, media: p.media })),
      );
      for (const part of job.parts) await this.printPart(job, part, printers);
      this.jobs.unshift(job);
      await this.save();
      return toPublic(job);
    });
  }

  private track(work: Promise<void>): void {
    const tracked = work.finally(() => this.running.delete(tracked));
    this.running.add(tracked);
  }

  private async fetchAndPrint(jobId: string, documentUrl: (index: number) => string): Promise<void> {
    const job = await this.serial(async () => this.jobs.find((j) => j.id === jobId));
    if (!job) return;
    for (const part of job.parts) {
      if (part.status !== 'waiting') continue;
      const target = join(this.dataDir, 'pdf', job.id, `${part.index}.pdf`);
      let downloaded: DownloadedPdf | null = null;
      let error: string | null = null;
      try {
        downloaded = await this.download(documentUrl(part.index), target);
      } catch (e) {
        error = e instanceof DownloadError || e instanceof Error ? e.message : String(e);
      }
      await this.serial(async () => {
        if (part.status !== 'waiting') {
          if (downloaded) await rm(target, { force: true });
          return;
        }
        if (!downloaded) {
          Object.assign(part, { status: 'failed', error });
        } else {
          Object.assign(part, { pdfFile: target, sides: downloaded.sides, media: downloaded.media });
          await this.printPart(job, part, await this.backend.listPrinters().catch(() => []));
        }
        this.touch(job);
        await this.save();
      });
    }
  }

  private async checkedPrinters(printerId: string | null) {
    const printers = await this.backend.listPrinters();
    if (printerId && !printers.some((p) => p.id === printerId)) throw new JobError('printer-not-found', `Unbekannter Drucker: ${printerId}`);
    return printers;
  }

  private create(
    id: string,
    contract: 1 | 2,
    source: PrintJobSource,
    printerId: string | null,
    parts: Omit<StoredPart, 'backendId' | 'status' | 'error'>[],
  ): StoredJob {
    const now = this.now().toISOString();
    return {
      id,
      contract,
      source,
      printer: { id: printerId ?? '', name: '' },
      createdAt: now,
      updatedAt: now,
      parts: parts.map((p) => ({ ...p, backendId: null, status: 'waiting', error: null })),
    };
  }

  private async printPart(job: StoredJob, part: StoredPart, printers: { id: string; name: string }[]): Promise<void> {
    try {
      const sent = await this.backend.submit(part.pdfFile as string, {
        printerId: job.printer.id || null,
        sides: part.sides,
        media: part.media,
        copies: part.copies,
        title: job.parts.length > 1 ? `${job.source.title} – ${part.title}` : job.source.title,
      });
      part.backendId = sent.backendId;
      job.printer = { id: sent.printerId, name: printers.find((p) => p.id === sent.printerId)?.name ?? sent.printerId };
    } catch (error) {
      part.status = 'failed';
      part.error = error instanceof Error ? error.message : String(error);
    }
  }

  private async refresh(): Promise<void> {
    let changed = false;
    for (const job of this.jobs) {
      for (const part of job.parts) {
        if (!OPEN.includes(part.status) || !part.backendId) continue;
        const state = await this.backend.state(part.backendId, job.printer.id).catch(() => null);
        if (!state) continue;
        if (state.status !== part.status || state.error !== part.error) {
          Object.assign(part, { status: state.status, error: state.error });
          this.touch(job);
          changed = true;
        }
      }
    }
    if (changed) await this.save();
  }

  private touch(job: StoredJob): void {
    job.updatedAt = this.now().toISOString();
  }

  private find(jobId: string): StoredJob {
    const job = this.jobs.find((j) => j.id === jobId);
    if (!job) throw new JobError('job-not-found', 'Auftrag nicht gefunden.', 404);
    return job;
  }

  private get file(): string {
    return join(this.dataDir, 'jobs.json');
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    try {
      this.jobs = (JSON.parse(await readFile(this.file, 'utf8')) as (StoredJob | LegacyStoredJob)[]).map(upgrade);
    } catch {
      this.jobs = [];
    }
    this.loaded = true;
    if (this.failInterrupted()) await this.save();
    await this.purge();
  }

  private failInterrupted(): boolean {
    let changed = false;
    for (const job of this.jobs) {
      for (const part of job.parts) {
        if (!OPEN.includes(part.status) || part.backendId) continue;
        Object.assign(part, { status: 'failed', error: INTERRUPTED });
        this.touch(job);
        changed = true;
      }
    }
    return changed;
  }

  private async purge(): Promise<void> {
    const limit = this.now().getTime() - this.retentionDays * DAY_MS;
    const old = this.jobs.filter((j) => new Date(j.createdAt).getTime() < limit);
    if (!old.length) return;
    this.jobs = this.jobs.filter((j) => !old.includes(j));
    const inUse = new Set(this.jobs.flatMap((j) => j.parts.map((p) => p.pdfFile)));
    for (const job of old) {
      for (const part of job.parts) if (part.pdfFile && !inUse.has(part.pdfFile)) await rm(part.pdfFile, { force: true });
      if (job.contract === 2 && !this.jobs.some((j) => j.parts.some((p) => p.pdfFile?.startsWith(join(this.dataDir, 'pdf', job.id))))) {
        await rm(join(this.dataDir, 'pdf', job.id), { recursive: true, force: true });
      }
    }
    await this.save();
  }

  private async save(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const tmp = `${this.file}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, JSON.stringify(this.jobs, null, 2));
      await rename(tmp, this.file);
    } catch (error) {
      await rm(tmp, { force: true });
      throw error;
    }
  }
}

function upgrade(job: StoredJob | LegacyStoredJob): StoredJob {
  if ('parts' in job && Array.isArray(job.parts)) return job as StoredJob;
  const legacy = job as LegacyStoredJob;
  return {
    id: legacy.id,
    contract: 1,
    source: legacy.source,
    printer: legacy.printer,
    createdAt: legacy.createdAt,
    updatedAt: legacy.updatedAt,
    parts: [
      {
        index: 0,
        title: legacy.source.title,
        pages: legacy.pages,
        copies: legacy.copies,
        pdfFile: legacy.pdfFile,
        sides: legacy.duplex ? 'two-sided-long-edge' : 'one-sided',
        media: 'A4',
        backendId: legacy.backendId,
        status: legacy.status,
        error: legacy.error,
      },
    ],
  };
}

function toPublic(job: StoredJob): PrintJob {
  const failed = job.parts.find((p) => p.status === 'failed');
  return {
    id: job.id,
    source: job.source,
    printer: job.printer,
    pages: job.parts.reduce((sum, p) => sum + p.pages, 0),
    status: aggregateStatus(job.parts),
    printedPages: null,
    error: failed?.error ?? null,
    ...(job.contract === 2
      ? {
          parts: {
            total: job.parts.length,
            done: job.parts.filter((p) => p.status === 'done').length,
            failed: job.parts.filter((p) => p.status === 'failed').length,
          },
        }
      : {}),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}
