import { Injectable } from '@angular/core';
import type { UploadImageMode } from '@vm-web/shared';
import type { PDFDocument } from 'pdf-lib';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

import { loadPdfJs, PDFJS_ASSETS } from '../../../shared/ui/pdf-session';
import { addBitonalPage, addJpegPage, type PageSize } from './pdf-page-image';
import { grayToRgba, otsuThreshold, packBits, toGray } from './raster';
import { isScanPage, type ScanOps } from './scan-detect';

export type ConvertMode = Exclude<UploadImageMode, 'original'>;

export interface ConvertOptions {
  signal?: AbortSignal;
  onProgress?: (page: number, total: number) => void;
}

export interface ConvertResult {
  file: File;
  convertedPages: number;
  before: number;
  after: number;
}

export const SCAN_DPI = 300;
export const MAX_CANVAS_PIXELS = 16_777_216;
const JPEG_QUALITY = 0.75;

type PdfJs = Awaited<ReturnType<typeof loadPdfJs>>;
type PdfLib = typeof import('pdf-lib');

export function renderScale(size: PageSize, dpi = SCAN_DPI, maxPixels = MAX_CANVAS_PIXELS): number {
  const wanted = dpi / 72;
  const pixels = size.width * size.height * wanted * wanted;
  return pixels <= maxPixels ? wanted : Math.sqrt(maxPixels / (size.width * size.height));
}

export function abortError(): DOMException {
  return new DOMException('Conversion cancelled', 'AbortError');
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

@Injectable({ providedIn: 'root' })
export class ScanConverter {
  supported(): boolean {
    return typeof document !== 'undefined' && typeof CompressionStream !== 'undefined' && typeof Response !== 'undefined';
  }

  async convert(file: Blob & { name?: string }, mode: ConvertMode, options: ConvertOptions = {}): Promise<ConvertResult | null> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const [lib, pdfLib] = await Promise.all([loadPdfJs(), import('pdf-lib')]);
    return this.withDocument(lib, bytes, async (doc) => {
      const scans = await scanPageNumbers(lib, doc, options.signal);
      if (!scans.size) return null;
      const source = await pdfLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      const out = await pdfLib.PDFDocument.create();
      const vectorIndices = Array.from({ length: doc.numPages }, (_, i) => i).filter((i) => !scans.has(i + 1));
      const copied = new Map((await out.copyPages(source, vectorIndices)).map((page, i) => [vectorIndices[i], page]));
      let done = 0;
      for (let number = 1; number <= doc.numPages; number++) {
        throwIfAborted(options.signal);
        const vector = copied.get(number - 1);
        if (vector) {
          out.addPage(vector);
          continue;
        }
        options.onProgress?.(++done, scans.size);
        await addScanPage(pdfLib, out, await doc.getPage(number), mode, options.signal);
      }
      const result = await out.save();
      if (out.getPageCount() !== doc.numPages || result.length >= bytes.length) return null;
      const name = file.name ?? 'scan.pdf';
      return { file: new File([result as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' }), convertedPages: scans.size, before: bytes.length, after: result.length };
    });
  }

  async previewPage(bytes: Uint8Array, pageNumber: number, mode: ConvertMode): Promise<Uint8Array | null> {
    const [lib, pdfLib] = await Promise.all([loadPdfJs(), import('pdf-lib')]);
    return this.withDocument(lib, bytes, async (doc) => {
      const page = await doc.getPage(Math.min(Math.max(1, pageNumber), doc.numPages));
      if (!(await pageIsScan(lib, page))) return null;
      const out = await pdfLib.PDFDocument.create();
      await addScanPage(pdfLib, out, page, mode);
      return out.save();
    });
  }

  private async withDocument<T>(lib: PdfJs, bytes: Uint8Array, work: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
    const task = lib.getDocument({ data: bytes.slice(), ...PDFJS_ASSETS });
    try {
      return await work(await task.promise);
    } finally {
      await task.destroy();
    }
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

function scanOps(lib: PdfJs): ScanOps {
  const ops = lib.OPS;
  return {
    save: ops.save,
    restore: ops.restore,
    transform: ops.transform,
    paintFormXObjectBegin: ops.paintFormXObjectBegin,
    paintFormXObjectEnd: ops.paintFormXObjectEnd,
    images: [ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject, ops.paintImageXObjectRepeat, ops.paintImageMaskXObjectRepeat],
  };
}

async function pageIsScan(lib: PdfJs, page: PDFPageProxy): Promise<boolean> {
  const list = await page.getOperatorList();
  const [x0, y0, x1, y1] = page.view;
  return isScanPage(list.fnArray, list.argsArray, scanOps(lib), [x0, y0, x1, y1]);
}

async function scanPageNumbers(lib: PdfJs, doc: PDFDocumentProxy, signal?: AbortSignal): Promise<Set<number>> {
  const scans = new Set<number>();
  for (let number = 1; number <= doc.numPages; number++) {
    throwIfAborted(signal);
    const page = await doc.getPage(number);
    if (await pageIsScan(lib, page)) scans.add(number);
    page.cleanup();
  }
  return scans;
}

async function addScanPage(pdfLib: PdfLib, out: PDFDocument, page: PDFPageProxy, mode: ConvertMode, signal?: AbortSignal): Promise<void> {
  const base = page.getViewport({ scale: 1 });
  const size = { width: base.width, height: base.height };
  const viewport = page.getViewport({ scale: renderScale(size) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport });
  const cancel = () => task.cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
  } catch (error) {
    throw signal?.aborted ? abortError() : error;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  try {
    throwIfAborted(signal);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    const { width, height } = canvas;
    const gray = toGray(context.getImageData(0, 0, width, height).data, width * height);
    if (mode === 'bw') {
      const packed = packBits(gray, width, height, otsuThreshold(gray));
      addBitonalPage(pdfLib, out, { width, height, deflated: await deflate(packed) }, size);
    } else {
      context.putImageData(new ImageData(grayToRgba(gray), width, height), 0, 0);
      await addJpegPage(out, await canvasJpeg(canvas), size);
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function canvasJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject) : reject(new Error('JPEG encoding failed'))),
      'image/jpeg',
      JPEG_QUALITY,
    ),
  );
}
