import type { ToastT } from 'ngx-sonner';

const VISUALLY_HIDDEN = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';
const ANNOUNCE_DELAY_MS = 100;

export function announcementOf(toast: ToastT): { text: string; urgent: boolean } | null {
  const parts = [toast.title, toast.description].filter((part): part is string => typeof part === 'string' && part.trim() !== '');
  if (parts.length === 0) return null;
  return { text: parts.join(' '), urgent: toast.important === true || toast.type === 'error' };
}

export class ToastAnnouncer {
  private readonly polite: HTMLElement;
  private readonly urgent: HTMLElement;
  private readonly announced = new Set<ToastT['id']>();

  constructor(private readonly document: Document) {
    this.polite = this.region('status', 'polite');
    this.urgent = this.region('alert', 'assertive');
  }

  update(toasts: readonly ToastT[]): void {
    const current = new Set(toasts.map((toast) => toast.id));
    for (const id of this.announced) if (!current.has(id)) this.announced.delete(id);
    for (const toast of toasts) {
      if (this.announced.has(toast.id)) continue;
      this.announced.add(toast.id);
      const announcement = announcementOf(toast);
      if (announcement) this.say(announcement.urgent ? this.urgent : this.polite, announcement.text);
    }
  }

  destroy(): void {
    this.polite.remove();
    this.urgent.remove();
  }

  private say(region: HTMLElement, text: string): void {
    region.textContent = '';
    setTimeout(() => (region.textContent = text), ANNOUNCE_DELAY_MS);
  }

  private region(role: string, live: string): HTMLElement {
    const region = this.document.createElement('div');
    region.setAttribute('role', role);
    region.setAttribute('aria-live', live);
    region.setAttribute('aria-atomic', 'true');
    region.setAttribute('data-toast-announcer', live);
    region.style.cssText = VISUALLY_HIDDEN;
    this.document.body.appendChild(region);
    return region;
  }
}
