import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { JoinFormResponse } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import global from '../../../../public/translate/de-DE/global.json';
import join from '../../../../public/translate/de-DE/join.scope.json';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/api-problem';
import { BrandingStore } from '../../core/branding/branding.store';
import { JoinPage } from './join-page';

registerLocaleData(localeDe);

const ACCESS = '01900000-0000-7000-8000-000000001001';
const form: JoinFormResponse = {
  clubName: 'MV Harmonie',
  fields: { address: 'hidden', phone: 'optional', gender: 'hidden', instrument: 'optional' },
  models: [
    { key: 'youth', name: 'Jugend', annualFeeCents: 3600, feeIsMinimum: false },
    { key: 'active', name: 'Aktiv', annualFeeCents: 6600, feeIsMinimum: false },
  ],
  consents: [{ id: ACCESS, name: 'Zugang zu VM-Web', text: 'Konto anlegen.' }],
  links: { statuteUrl: 'https://example.org/satzung.pdf', feeRulesUrl: null },
  guardianAge: 18,
  today: '2026-12-02',
};

async function render(get: () => unknown = () => of(form)) {
  const postVoid = vi.fn(() => of(undefined));
  await TestBed.configureTestingModule({
    imports: [JoinPage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'join/de-DE': join }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: { get, postVoid } },
      { provide: BrandingStore, useValue: { clubName: () => 'MV Harmonie', logoUrl: () => null, initials: () => 'MH', branding: () => ({ imprint: { kind: 'internal', href: '/impressum' }, privacy: { kind: 'internal', href: '/datenschutz' } }), loading: () => false } },
      { provide: LOCALE_ID, useValue: 'de-DE' },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(JoinPage);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, postVoid };
}

function type(el: HTMLElement, selector: string, value: string, event = 'input') {
  const input = el.querySelector(selector) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event(event));
}

describe('JoinPage (V-31, V-33)', () => {
  it('shows only configured fields and asks a minor for the guardian', async () => {
    const { fixture, el, postVoid } = await render();
    expect(el.textContent).toContain('Werde Mitglied');
    expect(el.textContent).not.toContain('Straße und Hausnummer');
    expect(el.textContent).toContain('Jugend');
    type(el, 'input[autocomplete="given-name"]', 'Mia');
    type(el, 'input[autocomplete="family-name"]', 'Krause');
    type(el, 'input[type="date"]', '2012-05-09', 'change');
    type(el, 'input[type="email"]', 'mia@example.org');
    await fixture.whenStable();
    expect(el.textContent).toContain('Erziehungsberechtigte Person');
    const section = el.querySelector('[aria-labelledby="h-guardian"]') as HTMLElement;
    const [first, last] = [...section.querySelectorAll<HTMLInputElement>('input[type="text"]')];
    first.value = 'Daniela';
    first.dispatchEvent(new Event('input'));
    last.value = 'Krause';
    last.dispatchEvent(new Event('input'));
    (section.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    (el.querySelector('input[type="radio"]') as HTMLInputElement).click();
    const checkboxes = [...el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
    checkboxes[1].click();
    checkboxes[2].click();
    await fixture.whenStable();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(postVoid).toHaveBeenCalledWith(expect.stringContaining('/join/submit'), {
      firstName: 'Mia',
      lastName: 'Krause',
      birthDate: '2012-05-09',
      email: 'mia@example.org',
      gender: null,
      phone: null,
      street: null,
      postalCode: null,
      city: null,
      instrument: null,
      modelKey: 'youth',
      consents: [{ consentTypeId: ACCESS, granted: true }],
      guardian: { firstName: 'Daniela', lastName: 'Krause', phone: null, email: null, agrees: true },
      statuteAccepted: true,
      website: '',
    });
    expect(el.textContent).toContain('mia@example.org');
    expect(el.textContent).toContain('Fast geschafft');
  });

  it('says when the online application is switched off', async () => {
    const { el } = await render(() => throwError(() => new ApiProblem(404, 'not-found')));
    expect(el.textContent).toContain('nimmt keine Anträge online an');
    const links = [...el.querySelectorAll('main a')].map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links).toEqual([['Kontakt im Impressum', '/impressum'], ['Zur Startseite', '/me']]);
  });

  it('offers to load the form again after a failure', async () => {
    const { el } = await render(() => throwError(() => new ApiProblem(500, 'internal-error')));
    expect(el.querySelector('vm-section-problem button')?.textContent).toContain('Erneut versuchen');
  });
});
