import { createWriteStream, type WriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { dirname } from 'node:path';

import { PRINT_MEDIA_HEADER, PRINT_SIDES_HEADER, printMediaSchema, printSidesSchema, type PrintMedia, type PrintSides } from '@vm-web/shared';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export class DownloadError extends Error {
  constructor(
    readonly code: 'download-failed' | 'download-too-large',
    message: string,
  ) {
    super(message);
  }
}

export interface DownloadedPdf {
  sides: PrintSides;
  media: PrintMedia;
  bytes: number;
}

const PDF_MAGIC = '%PDF-';
const BUSY_RETRIES = 5;

export interface DownloadOptions {
  maxBytes: number;
  fetch?: Fetch;
  wait?: (ms: number) => Promise<void>;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function closeStream(stream: WriteStream): Promise<void> {
  if (stream.closed) return Promise.resolve();
  return new Promise((resolve) => {
    stream.once('close', resolve);
    stream.destroy();
  });
}

export async function downloadPdf(url: string, target: string, options: DownloadOptions): Promise<DownloadedPdf> {
  const fetchFn = options.fetch ?? fetch;
  const wait = options.wait ?? sleep;
  let response: Response | null = null;
  for (let attempt = 0; attempt <= BUSY_RETRIES; attempt++) {
    try {
      response = await fetchFn(url, { redirect: 'error', headers: { Accept: 'application/pdf' } });
    } catch (error) {
      throw new DownloadError('download-failed', `VM-Web nicht erreichbar: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (response.status !== 503 || attempt === BUSY_RETRIES) break;
    await response.body?.cancel();
    await wait(1000 * 2 ** attempt);
  }
  if (!response || !response.ok || !response.body) {
    throw new DownloadError(response?.status === 413 ? 'download-too-large' : 'download-failed', `VM-Web antwortet mit ${response?.status ?? 'nichts'}.`);
  }
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > options.maxBytes) {
    await response.body.cancel();
    throw new DownloadError('download-too-large', 'Das PDF ist zu groß.');
  }
  const sides = printSidesSchema.safeParse(response.headers.get(PRINT_SIDES_HEADER));
  const media = printMediaSchema.safeParse(response.headers.get(PRINT_MEDIA_HEADER));

  await mkdir(dirname(target), { recursive: true });
  const out = createWriteStream(target);
  let bytes = 0;
  let head = '';
  try {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > options.maxBytes) {
        await reader.cancel();
        throw new DownloadError('download-too-large', 'Das PDF ist zu groß.');
      }
      if (head.length < PDF_MAGIC.length) head += String.fromCharCode(...value.subarray(0, PDF_MAGIC.length - head.length));
      if (!out.write(value)) await new Promise<void>((resolve) => out.once('drain', () => resolve()));
    }
    if (head !== PDF_MAGIC) throw new DownloadError('download-failed', 'Die Datei ist kein PDF.');
    await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
  } catch (error) {
    await closeStream(out);
    await rm(target, { force: true });
    throw error;
  }
  return { sides: sides.success ? sides.data : 'one-sided', media: media.success ? media.data : 'A4', bytes };
}
