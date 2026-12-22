import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';

const PDFJS_BASE = new URL('/pdfjs', document.baseURI).href;

export const PDFJS_ASSETS = {
  wasmUrl: `${PDFJS_BASE}/wasm/`,
  standardFontDataUrl: `${PDFJS_BASE}/standard_fonts/`,
  cMapUrl: `${PDFJS_BASE}/cmaps/`,
};

type PdfJs = typeof import('pdfjs-dist');
let pdfjs: Promise<PdfJs> | undefined;

async function loadWithWorker(): Promise<PdfJs> {
  const [lib, worker] = await Promise.all([import('pdfjs-dist'), fetch(`${PDFJS_BASE}/pdf.worker.min.mjs`)]);
  const type = worker.headers.get('content-type') ?? '';
  if (!worker.ok || !type.includes('javascript')) throw new Error(`pdf.js worker answers ${worker.status} ${type}`);
  const script = new Blob([await worker.arrayBuffer()], { type: 'text/javascript' });
  lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(script);
  return lib;
}

export function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= loadWithWorker().catch((error: unknown) => {
    pdfjs = undefined;
    throw error;
  });
  return pdfjs;
}

export class PdfSession {
  private task: PDFDocumentLoadingTask | undefined;
  private version = 0;
  private disposed = false;

  constructor(private readonly loadLibrary: () => Promise<Pick<PdfJs, 'getDocument'>> = loadPdfJs) {}

  async open(source: string | Uint8Array): Promise<PDFDocumentProxy | null> {
    if (this.disposed) return null;
    const version = ++this.version;
    const outdated = () => version !== this.version;
    try {
      await this.release();
      const lib = await this.loadLibrary();
      if (outdated()) return null;
      const input = typeof source === 'string' ? { url: source, withCredentials: true } : { data: source.slice() };
      this.task = lib.getDocument({ ...input, ...PDFJS_ASSETS });
      const doc = await this.task.promise;
      return outdated() ? null : doc;
    } catch (error) {
      if (outdated()) return null;
      throw error;
    }
  }

  close(): Promise<void> {
    this.version++;
    return this.release();
  }

  dispose(): Promise<void> {
    this.disposed = true;
    return this.close();
  }

  private async release(): Promise<void> {
    const task = this.task;
    this.task = undefined;
    await task?.destroy();
  }
}
