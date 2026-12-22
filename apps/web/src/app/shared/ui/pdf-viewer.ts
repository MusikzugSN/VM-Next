import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

import { VmIconButton } from '@vm-web/ui';

import { observeWidth } from './observe-width';
import { PdfSession } from './pdf-session';

/** Page buttons are shown up to this count; above it only previous/next. */
export const MAX_PAGE_BUTTONS = 10;

export function clampPage(page: number, count: number): number {
  return Math.min(Math.max(1, Math.round(page)), Math.max(1, count));
}

/**
 * PDF preview with pdf.js (M-6, N-12): one page at a time, fitted to the width, with
 * previous/next, page buttons and arrow keys. The current page is announced politely.
 */
@Component({
  selector: 'vm-pdf-viewer',
  imports: [NgIcon, TranslocoPipe, VmIconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  templateUrl: './pdf-viewer.html',
})
export class PdfViewer {
  /** URL of the PDF (same origin, cookie session). */
  readonly src = input.required<string>();

  protected readonly maxPageButtons = MAX_PAGE_BUTTONS;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly page = signal(1);
  protected readonly pageCount = signal(0);
  protected readonly pages = signal<number[]>([]);

  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private doc: PDFDocumentProxy | undefined;
  private readonly pdf = new PdfSession();
  private renderTask: RenderTask | undefined;
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => {
      const src = this.src();
      untracked(() => void this.load(src));
    });
    afterNextRender(() => {
      this.destroyRef.onDestroy(observeWidth(this.frame().nativeElement, () => void this.render()));
    });
    this.destroyRef.onDestroy(() => {
      this.reset();
      void this.pdf.close();
    });
  }

  protected go(page: number): void {
    const next = clampPage(page, this.pageCount());
    if (next === this.page()) return;
    this.page.set(next);
    void this.render();
  }

  private async load(src: string): Promise<void> {
    this.state.set('loading');
    this.reset();
    let doc: PDFDocumentProxy | null = null;
    try {
      doc = await this.pdf.open(src);
      if (!doc) return;
      this.doc = doc;
      this.pageCount.set(doc.numPages);
      this.pages.set(Array.from({ length: doc.numPages }, (_, i) => i + 1));
      this.page.set(1);
      await this.render();
      if (this.doc === doc) this.state.set('ready');
    } catch {
      if (!doc || this.doc === doc) this.state.set('error');
    }
  }

  private reset(): void {
    this.renderTask?.cancel();
    this.doc = undefined;
  }

  private async render(): Promise<void> {
    const doc = this.doc;
    if (!doc) return;
    const page = await doc.getPage(this.page());
    if (doc !== this.doc) return;
    const frameWidth = this.frame().nativeElement.clientWidth - 32;
    const base = page.getViewport({ scale: 1 });
    const scale = Math.max(0.25, Math.min(frameWidth / base.width, 2.5));
    const ratio = window.devicePixelRatio || 1;
    const viewport = page.getViewport({ scale: scale * ratio });
    const canvas = this.canvas().nativeElement;
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${Math.floor(viewport.width / ratio)}px`;
    canvas.style.height = `${Math.floor(viewport.height / ratio)}px`;
    this.renderTask?.cancel();
    this.renderTask = page.render({ canvas, viewport });
    try {
      await this.renderTask.promise;
    } catch {
      // Cancelled by a newer render (resize, page change).
    }
  }
}
