import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ConsentCodeResponse } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import consent from '../../../../public/translate/de-DE/consent.scope.json';
import global from '../../../../public/translate/de-DE/global.json';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/api-problem';
import { SessionStore } from '../../core/auth/session.store';
import { BrandingStore } from '../../core/branding/branding.store';
import { ConsentCodePage } from './consent-code-page';

registerLocaleData(localeDe);

const PHOTO = '01900000-0000-7000-8000-000000000901';
const LIST = '01900000-0000-7000-8000-000000000902';
const CODE = 'EW-4F8H-2KQ7';

const anonymous: ConsentCodeResponse = {
  state: 'anonymous',
  code: CODE,
  clubName: 'MV Harmonie',
  initials: 'S. L.',
  validUntil: '2027-02-14',
  types: [
    { id: PHOTO, name: 'Fotos', text: 'Website und Social Media' },
    { id: LIST, name: 'Geburtstagsliste', text: 'im Probenraum' },
  ],
};

async function render(resolve: ConsentCodeResponse, code: string | null = CODE, verify: () => unknown = () => of({ token: 't'.repeat(32), name: 'Sabine Lorenz', needsGuardian: false, types: [{ id: PHOTO, current: 'granted' }, { id: LIST, current: 'open' }] })) {
  const post = vi.fn((url: string) => (url.endsWith('/verify') ? verify() : of(undefined)));
  const postVoid = vi.fn(() => of(undefined));
  await TestBed.configureTestingModule({
    imports: [
      ConsentCodePage,
      TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'consent/de-DE': consent }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true }),
    ],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: ApiClient, useValue: { get: () => of(resolve), post, postVoid } },
      { provide: SessionStore, useValue: { logout: vi.fn() } },
      { provide: BrandingStore, useValue: { clubName: () => 'MV Harmonie', logoUrl: () => null, initials: () => 'MH', branding: () => null, loading: () => false } },
      { provide: LOCALE_ID, useValue: 'de-DE' },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ConsentCodePage);
  if (code) fixture.componentRef.setInput('code', code);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, post, postVoid };
}

const button = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

describe('ConsentCodePage (V-48)', () => {
  it('asks for the birth date first and shows only the initials', async () => {
    const { el } = await render(anonymous);
    expect(el.textContent).toContain('Formular EW-4F8H-2KQ7 für S. L.');
    expect(el.querySelector('input[type="date"]')).toBeTruthy();
    expect(el.querySelector('vm-switch')).toBeNull();
  });

  it('shows the decisions after a correct birth date and sends them with the token', async () => {
    const { fixture, el, post, postVoid } = await render(anonymous);
    const date = el.querySelector('input[type="date"]') as HTMLInputElement;
    date.value = '1987-08-11';
    date.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    button(el, 'Weiter').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining(`/consent-code/${CODE}/verify`), { birthDate: '1987-08-11' }, expect.anything());
    expect(el.textContent).toContain('Hallo Sabine Lorenz');
    expect(el.querySelectorAll('vm-switch')).toHaveLength(2);
    button(el, 'Absenden').click();
    await fixture.whenStable();
    expect(postVoid).toHaveBeenCalledWith(expect.stringContaining(`/consent-code/${CODE}/submit`), {
      token: 't'.repeat(32),
      decisions: [
        { consentTypeId: PHOTO, decision: 'granted' },
        { consentTypeId: LIST, decision: 'revoked' },
      ],
      grantedBy: null,
    });
    expect(el.textContent).toContain('Danke!');
  });

  it('marks a wrong birth date', async () => {
    const { fixture, el } = await render(anonymous, CODE, () => throwError(() => new ApiProblem(400, 'form-code-mismatch')));
    const date = el.querySelector('input[type="date"]') as HTMLInputElement;
    date.value = '1990-01-01';
    date.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    button(el, 'Weiter').click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Das Geburtsdatum passt nicht');
  });

  it('forwards people who may record paper to the quick entry', async () => {
    await render({ state: 'quick-entry', code: CODE });
    const router = TestBed.inject(Router);
    await vi.waitFor(() => expect(router.url).toBe(`/members/tasks/forms?code=${CODE}`));
  });

  it('explains used and foreign codes', async () => {
    expect((await render({ state: 'used' })).el.textContent).toContain('Schon erledigt');
    TestBed.resetTestingModule();
    expect((await render({ state: 'foreign' })).el.textContent).toContain('anderen Mitglied');
  });

  it('opens a typed code without a code in the address', async () => {
    const { fixture, el } = await render(anonymous, null);
    const input = el.querySelector('input') as HTMLInputElement;
    input.value = '4f8h 2kq7';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    button(el, 'Weiter').click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(`/einwilligung/${CODE}`));
  });
});
