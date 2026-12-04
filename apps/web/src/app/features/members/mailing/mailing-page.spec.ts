import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { EMPTY_RECIPIENT_FILTER, type MailingFilterOptionsResponse, type ResolvedRecipientsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { MailingPage } from './mailing-page';

registerLocaleData(localeDe);

const YOUTH = '01900000-0000-7000-8000-000000000011';
const BEN = '01900000-0000-7000-8000-000000000012';
const options = (canSend: boolean): MailingFilterOptionsResponse => ({
  ensembles: [{ id: YOUTH, name: 'Jugendorchester' }],
  statuses: [{ key: 'active', name: 'Aktiv' }],
  models: [{ key: 'youth', name: 'Jugend' }],
  qualificationTypes: [],
  mailConfigured: true,
  canSend,
});
const resolved: ResolvedRecipientsResponse = {
  complete: true,
  recipients: [{ email: 'dirk@example.org', name: 'Dirk Becker', via: 'guardian', forNames: ['Yvo'] }],
  excluded: [{ member: { id: BEN, name: 'Ben Becker' }, reason: 'no-email' }],
};

async function render(canSend = true) {
  setViewportWidth(1440);
  const posts: Array<{ url: string; body: unknown }> = [];
  const api = {
    get: (url: string) => {
      if (url.endsWith('/filter-options')) return of(options(canSend));
      if (url.endsWith('/history')) return of({ items: [{ id: BEN, createdAt: '2026-11-30T18:00:00.000Z', by: 'Mia', listName: null, subject: 'Probe', necessary: false, recipients: 3, sent: 2, failed: 1, state: 'done' }] });
      return of({ items: [] });
    },
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return of(resolved);
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      MailingPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MailingPage);
  await fixture.whenStable();
  return { fixture, posts, el: fixture.nativeElement as HTMLElement };
}

const click = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)?.click();

describe('MailingPage (V-44, V-45)', () => {
  it('resolves the recipients of the chosen filter and explains who is left out', async () => {
    const { el, fixture, posts } = await render();
    const youth = [...el.querySelectorAll('label')].find((l) => l.textContent?.includes('Jugendorchester'))?.querySelector('input') as HTMLInputElement;
    youth.click();
    const target = el.querySelector('select') as HTMLSelectElement;
    expect([...target.options].map((o) => o.textContent?.trim())).toContain('Keine – eigener Filter');
    click(el, 'Empfänger ermitteln');
    await fixture.whenStable();
    expect(posts[0]).toEqual({ url: '/internal/v1/mailing/recipients/resolve', body: { filter: { ...EMPTY_RECIPIENT_FILTER, ensembleIds: [YOUTH] }, necessary: false } });
    const text = el.textContent ?? '';
    expect(text).toContain('1 Empfänger:innen');
    expect(text).toContain('1 ausgenommen');
    expect(text).toContain('Ben Becker – keine E-Mail-Adresse');
    expect(text).toContain('für Yvo');
    expect(text).toContain('An 1 senden');
  });

  it('shows the message and the history only with member.mail', async () => {
    const withMail = await render(true);
    expect(withMail.el.textContent).toContain('2 · Nachricht');
    expect(withMail.el.textContent).toContain('2 von 3');
    expect(withMail.el.textContent).toContain('1 fehlgeschlagen');
    TestBed.resetTestingModule();
    const without = await render(false);
    expect(without.el.textContent).not.toContain('2 · Nachricht');
    expect(without.el.textContent).not.toContain('Verlauf');
  });
});
