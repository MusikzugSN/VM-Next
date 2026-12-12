import { DOCUMENT } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

@Directive({
  selector: '[vmKeepFocus]',
  host: { '(focusin)': 'remember($event)', '(document:pointerdown)': 'forget($event)' },
})
export class KeepFocus {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private last: HTMLElement | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new MutationObserver(() => this.restore());
      observer.observe(this.host, { childList: true, subtree: true });
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected remember(event: FocusEvent): void {
    this.last = event.target as HTMLElement;
  }

  protected forget(event: Event): void {
    if (this.last && !this.last.contains(event.target as Node)) this.last = null;
  }

  private restore(): void {
    const active = this.document.activeElement;
    if (!this.last || !this.host.contains(this.last) || (active && active !== this.document.body && active !== this.last)) return;
    focusable(this.last)?.focus();
  }
}

function focusable(element: HTMLElement): HTMLElement | null {
  const candidates = [element, element.nextElementSibling, element.previousElementSibling];
  return candidates.find((c): c is HTMLElement => c instanceof HTMLElement && !c.matches(':disabled')) ?? null;
}
