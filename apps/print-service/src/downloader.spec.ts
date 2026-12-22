import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { DownloadError, downloadPdf, type Fetch } from './downloader';

const PDF = new TextEncoder().encode('%PDF-1.7\n%test\n');

describe('downloadPdf (D-3)', () => {
  let dir: string;
  let target: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'vmweb-dl-'));
    target = join(dir, 'pdf', 'job', '0.pdf');
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  const respond =
    (...responses: (() => Response)[]): Fetch & { calls: RequestInit[] } => {
      const calls: RequestInit[] = [];
      const fn = async (_url: string, init: RequestInit) => {
        calls.push(init);
        return (responses[calls.length - 1] ?? responses[responses.length - 1])();
      };
      return Object.assign(fn, { calls });
    };
  const pdf = (headers: Record<string, string> = {}) => () => new Response(PDF, { headers: { 'Content-Type': 'application/pdf', ...headers } });

  it('stores the PDF, refuses redirects and takes only known print options', async () => {
    const fetch = respond(pdf({ 'VMWeb-Print-Sides': 'two-sided-short-edge', 'VMWeb-Print-Media': 'A4' }));
    expect(await downloadPdf('https://x/doc/0', target, { maxBytes: 1024, fetch })).toEqual({ sides: 'two-sided-short-edge', media: 'A4', bytes: PDF.byteLength });
    expect(fetch.calls[0].redirect).toBe('error');
    expect(await readFile(target)).toEqual(Buffer.from(PDF));

    const odd = respond(pdf({ 'VMWeb-Print-Sides': 'both; rm -rf', 'VMWeb-Print-Media': 'Letter' }));
    expect(await downloadPdf('https://x/doc/0', target, { maxBytes: 1024, fetch: odd })).toMatchObject({ sides: 'one-sided', media: 'A4' });
  });

  it('waits and tries again while VM-Web is busy', async () => {
    const waits: number[] = [];
    const fetch = respond(
      () => new Response('', { status: 503 }),
      () => new Response('', { status: 503 }),
      pdf(),
    );
    await downloadPdf('https://x/doc/0', target, { maxBytes: 1024, fetch, wait: async (ms) => void waits.push(ms) });
    expect(waits).toEqual([1000, 2000]);
  });

  it('reports a file that cannot be written instead of ending the service', async () => {
    await mkdir(target, { recursive: true });
    const large = () => new Response(Buffer.concat([PDF, Buffer.alloc(300_000)]));
    await expect(downloadPdf('https://x/doc/0', target, { maxBytes: 1_000_000, fetch: respond(large) })).rejects.toThrow(/EISDIR|directory/);
  });

  it('keeps nothing of failed, oversized or non-PDF downloads', async () => {
    const fail = (fetch: Fetch, maxBytes = 1024) => downloadPdf('https://x/doc/0', target, { maxBytes, fetch }).catch((e: unknown) => e);
    expect(await fail(respond(() => new Response('', { status: 404 })))).toMatchObject({ code: 'download-failed' });
    expect(await fail(respond(() => new Response('', { status: 413 })))).toMatchObject({ code: 'download-too-large' });
    expect(await fail(respond(pdf()), 4)).toMatchObject({ code: 'download-too-large' });
    expect(await fail(respond(() => new Response('<html>')))).toBeInstanceOf(DownloadError);
    expect(
      await fail(async () => {
        throw new TypeError('redirect');
      }),
    ).toMatchObject({ code: 'download-failed' });
    await expect(stat(target)).rejects.toThrow();
  });
});
