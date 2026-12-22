import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';

interface ActivePage {
  canvas: HTMLCanvasElement;
  page?: PDFPageProxy;
  task?: RenderTask;
}

export class PageCanvases {
  private readonly active = new Map<number, ActivePage>();

  constructor(
    private readonly pageWidth: number,
    private readonly loadPage: (pageNumber: number) => Promise<PDFPageProxy>,
    private readonly ratioKnown: (pageNumber: number, ratio: number) => void,
  ) {}

  async show(pageNumber: number, canvas: HTMLCanvasElement): Promise<void> {
    if (this.active.has(pageNumber)) return;
    const entry: ActivePage = { canvas };
    this.active.set(pageNumber, entry);
    try {
      const page = await this.loadPage(pageNumber);
      if (this.active.get(pageNumber) !== entry) return;
      entry.page = page;
      const base = page.getViewport({ scale: 1 });
      this.ratioKnown(pageNumber, base.width / base.height);
      const viewport = page.getViewport({ scale: (this.pageWidth / base.width) * (window.devicePixelRatio || 1) });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      entry.task = page.render({ canvas, viewport });
      await entry.task.promise;
    } catch {
      if (this.active.get(pageNumber) === entry) this.hide(pageNumber);
    }
  }

  hide(pageNumber: number): void {
    const entry = this.active.get(pageNumber);
    if (!entry) return;
    this.active.delete(pageNumber);
    entry.task?.cancel();
    entry.page?.cleanup();
    entry.canvas.width = 0;
    entry.canvas.height = 0;
  }

  clear(): void {
    for (const pageNumber of [...this.active.keys()]) this.hide(pageNumber);
  }
}
