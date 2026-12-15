import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { LegalLink } from '@vm-web/shared';

import global from '../../../../public/translate/de-DE/global.json';
import auth from '../../../../public/translate/de-DE/auth.scope.json';
import { BrandingStore } from '../../core/branding/branding.store';
import { BlockedPage } from './blocked-page';

async function render(imprint: LegalLink | null) {
  const branding = imprint ? { clubName: 'Musikzug', logoUrl: null, imprint, privacy: imprint } : null;
  await TestBed.configureTestingModule({
    imports: [
      BlockedPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'auth/de-DE': auth },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([]),
      {
        provide: BrandingStore,
        useValue: { branding: signal(branding), clubName: signal('Musikzug'), logoUrl: signal(null), initials: signal('MU') },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(BlockedPage);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const contactLink = (el: HTMLElement) => [...el.querySelectorAll('main a')].find((a) => a.textContent?.includes('Zum Kontakt')) ?? null;

describe('BlockedPage (A-5)', () => {
  it('links the contact action to the internal imprint and drops the contact box', async () => {
    const el = await render({ kind: 'internal', href: '/impressum' });
    expect(contactLink(el)?.getAttribute('href')).toBe('/impressum');
    expect(el.textContent).not.toContain('Kontakt zum Verein');
    expect(el.textContent).toContain('Mit anderem Konto anmelden');
  });

  it('links the contact action to an external imprint', async () => {
    const el = await render({ kind: 'external', href: 'https://example.org/impressum' });
    expect(contactLink(el)?.getAttribute('href')).toBe('https://example.org/impressum');
  });

  it('offers no contact action before the branding is loaded', async () => {
    expect(contactLink(await render(null))).toBeNull();
  });
});
