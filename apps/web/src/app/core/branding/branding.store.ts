import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { apiUrl, loginPageResponseSchema } from '@vm-web/shared';

import { ApiClient } from '../api/api-client';
import { valueOr } from '../util/resource-value';

/** Club name, logo, banner and legal links (S-4); public, loaded once per page load. */
@Injectable({ providedIn: 'root' })
export class BrandingStore {
  private readonly api = inject(ApiClient);
  private readonly document = inject(DOCUMENT);

  private readonly resource = rxResource({
    stream: () => this.api.get(apiUrl('auth', 'loginPage'), loginPageResponseSchema),
  });

  readonly branding = computed(() => valueOr(this.resource, null));
  readonly loading = this.resource.isLoading;
  readonly clubName = computed(() => this.branding()?.clubName ?? null);
  readonly logoUrl = computed(() => this.branding()?.logoUrl ?? null);
  /** Two letters for the logo placeholder, e.g. „Musikzug Musterstadt“ → „MM“. */
  readonly initials = computed(() => initials(this.clubName() ?? 'VM-Web'));

  constructor() {
    // The club logo doubles as favicon; without one (or before branding loads) the bundled favicon.ico stays.
    effect(() => {
      const branding = this.branding();
      if (branding) setFavicon(this.document, branding.logoUrl ?? DEFAULT_FAVICON);
    });
  }

  /** After the club settings or the logo changed (S-4). */
  reload(): void {
    this.resource.reload();
  }
}

const DEFAULT_FAVICON = 'favicon.ico';

function setFavicon(document: Document, href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') === href) return;
  link.removeAttribute('type'); // the logo is PNG/JPEG/WebP/SVG, not x-icon
  link.href = href;
}

export function initials(name: string): string {
  const words = name
    .split(/[\s-]+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  const letters = words.length >= 2 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
