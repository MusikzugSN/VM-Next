import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

const TOLERANCE_PX = 1;

@Directive({
  selector: '[vmScrollHint]',
  host: { '(scroll)': 'update()' },
})
export class ScrollHint {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.update();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => this.update());
      observer.observe(this.host);
      for (const child of this.host.children) observer.observe(child);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected update(): void {
    const { scrollTop, scrollHeight, clientHeight } = this.host;
    this.host.toggleAttribute('data-more-above', scrollTop > TOLERANCE_PX);
    this.host.toggleAttribute('data-more-below', scrollTop + clientHeight < scrollHeight - TOLERANCE_PX);
  }
}
