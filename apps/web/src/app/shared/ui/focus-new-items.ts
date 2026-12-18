import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

import { focusFirstIn } from '../../core/a11y/focus';

@Directive({
  selector: '[vmFocusNewItems]',
  exportAs: 'vmFocusNewItems',
})
export class FocusNewItems {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private observer: MutationObserver | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  expectMore(): void {
    this.stop();
    const count = this.host.children.length;
    this.observer = new MutationObserver(() => {
      const first = this.host.children[count];
      if (!(first instanceof HTMLElement)) return;
      this.stop();
      focusFirstIn(first);
    });
    this.observer.observe(this.host, { childList: true });
  }

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
  }
}
