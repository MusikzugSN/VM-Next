import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, OnDestroy, inject, input } from '@angular/core';

export const TOOLTIP_SHOW_DELAY = 500;
export const TOOLTIP_HIDE_DELAY = 150;
const GAP = 4;
const TOOLTIP_CLASS =
  'pointer-events-auto fixed z-[1000] max-w-xs rounded-extra-small bg-inverse-surface px-2 py-1 text-body-small text-inverse-on-surface forced-colors:border forced-colors:border-[CanvasText]';

@Directive({
  selector: '[vmTooltip]',
  host: {
    '(mouseenter)': 'scheduleShow()',
    '(mouseleave)': 'scheduleHide()',
    '(focusin)': 'showOnKeyboardFocus()',
    '(focusout)': 'hide()',
    '(click)': 'hide()',
  },
})
export class VmTooltip implements OnDestroy {
  readonly vmTooltip = input<string | null | undefined>('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private tip: HTMLElement | null = null;
  private showTimer: ReturnType<typeof setTimeout> | undefined;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !this.tip) return;
    this.hide();
    if (this.host.nativeElement.contains(event.target as Node)) event.stopPropagation();
  };

  protected scheduleShow(): void {
    clearTimeout(this.hideTimer);
    if (this.tip) return;
    clearTimeout(this.showTimer);
    this.showTimer = setTimeout(() => this.show(), TOOLTIP_SHOW_DELAY);
  }

  protected scheduleHide(): void {
    clearTimeout(this.showTimer);
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hide(), TOOLTIP_HIDE_DELAY);
  }

  protected showOnKeyboardFocus(): void {
    if (this.host.nativeElement.matches(':focus-visible')) this.show();
  }

  get visible(): boolean {
    return this.tip !== null;
  }

  show(): void {
    clearTimeout(this.showTimer);
    clearTimeout(this.hideTimer);
    const text = this.text();
    if (this.tip || !text || this.isDisabled()) return;
    const tip = this.document.createElement('div');
    tip.setAttribute('role', 'tooltip');
    tip.setAttribute('aria-hidden', 'true');
    tip.className = TOOLTIP_CLASS;
    tip.textContent = text;
    tip.addEventListener('mouseenter', () => clearTimeout(this.hideTimer));
    tip.addEventListener('mouseleave', () => this.scheduleHide());
    this.document.body.appendChild(tip);
    this.tip = tip;
    this.place(tip);
    this.document.addEventListener('keydown', this.onKeydown, true);
  }

  hide(): void {
    clearTimeout(this.showTimer);
    clearTimeout(this.hideTimer);
    if (!this.tip) return;
    this.tip.remove();
    this.tip = null;
    this.document.removeEventListener('keydown', this.onKeydown, true);
  }

  ngOnDestroy(): void {
    this.hide();
  }

  private text(): string {
    return (this.vmTooltip() || this.host.nativeElement.getAttribute('aria-label') || '').trim();
  }

  private isDisabled(): boolean {
    const el = this.host.nativeElement;
    return el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true';
  }

  private place(tip: HTMLElement): void {
    const anchor = this.host.nativeElement.getBoundingClientRect();
    const view = this.document.defaultView;
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const viewWidth = view?.innerWidth ?? 0;
    const viewHeight = view?.innerHeight ?? 0;
    const below = anchor.bottom + GAP;
    const top = below + height > viewHeight && anchor.top - GAP - height >= 0 ? anchor.top - GAP - height : below;
    const centered = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.max(GAP, Math.min(centered, viewWidth - width - GAP));
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }
}
