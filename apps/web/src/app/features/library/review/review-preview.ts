import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

import { observeWidth } from '../../../shared/ui/observe-width';
import { PdfSession } from '../../../shared/ui/pdf-session';
import type { CropMargins, Rotation } from './review-model';

@Component({
  selector: 'vm-review-preview',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-0 flex-1' },
  templateUrl: './review-preview.html',
})
export class ReviewPreview {
  readonly src = input.required<string | Uint8Array>();
  readonly page = input(1);
  readonly rotation = input<Rotation>(0);
  readonly crop = input<CropMargins | null>(null);
  readonly zoom = input(1);
  readonly dimmed = input(false);
  readonly pageCount = output<number>();

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  private readonly pdf = new PdfSession();
  private doc: PDFDocumentProxy | undefined;
  private renderTask: RenderTask | undefined;
  private renderRun = 0;
  private rendered = false;

  constructor() {
    effect(() => {
      const src = this.src();
      untracked(() => void this.load(src));
    });
    effect(() => {
      this.page();
      this.rotation();
      this.zoom();
      untracked(() => void this.render());
    });
    afterNextRender(() => {
      this.destroyRef.onDestroy(observeWidth(this.frame().nativeElement, () => void this.render()));
      this.rendered = true;
      void this.render();
    });
    this.destroyRef.onDestroy(() => {
      this.reset();
      void this.pdf.dispose();
    });
  }

  private async load(src: string | Uint8Array): Promise<void> {
    this.state.set('loading');
    this.reset();
    try {
      const doc = await this.pdf.open(src);
      if (!doc) return;
      this.doc = doc;
      this.pageCount.emit(doc.numPages);
    } catch {
      this.state.set('error');
      return;
    }
    await this.render();
  }

  private reset(): void {
    this.renderTask?.cancel();
    this.doc = undefined;
  }

  private async render(): Promise<void> {
    const doc = this.doc;
    if (!doc || !this.rendered) return;
    const pageNumber = Math.min(Math.max(1, this.page()), doc.numPages);
    const run = ++this.renderRun;
    const current = () => doc === this.doc && run === this.renderRun;
    try {
      const page = await doc.getPage(pageNumber);
      if (!current()) return;
      const rotation = (page.rotate + this.rotation()) % 360;
      const base = page.getViewport({ scale: 1, rotation });
      const available = this.frame().nativeElement.clientWidth - 32;
      const scale = Math.max(0.2, Math.min((available / base.width) * this.zoom(), 4));
      const ratio = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: scale * ratio, rotation });
      const canvas = this.canvas().nativeElement;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(viewport.width / ratio)}px`;
      canvas.style.height = `${Math.floor(viewport.height / ratio)}px`;
      this.renderTask?.cancel();
      this.renderTask = page.render({ canvas, viewport });
      await this.renderTask.promise;
      if (current()) this.state.set('ready');
    } catch {
      if (current()) this.state.set('error');
    }
  }
}
