import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

const WAIT_MS = 10_000;

export function focusSectionFromUrl(): void {
  const document = inject(DOCUMENT);
  const destroyRef = inject(DestroyRef);
  let stop: () => void = () => undefined;
  destroyRef.onDestroy(() => stop());

  const focus = (section: string): boolean => {
    const target = document.getElementById(section) ?? document.querySelector<HTMLElement>(`[data-section="${CSS.escape(section)}"]`);
    if (!target) return false;
    if (/^H[1-6]$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
    target.scrollIntoView?.({ block: 'center' });
    target.focus({ preventScroll: true });
    return true;
  };

  inject(ActivatedRoute).fragment.pipe(takeUntilDestroyed(destroyRef)).subscribe((section) => {
    stop();
    if (!section || focus(section)) return;
    const observer = new MutationObserver(() => {
      if (focus(section)) stop();
    });
    const timer = setTimeout(() => stop(), WAIT_MS);
    stop = () => {
      observer.disconnect();
      clearTimeout(timer);
    };
    observer.observe(document.body, { childList: true, subtree: true });
  });
}
