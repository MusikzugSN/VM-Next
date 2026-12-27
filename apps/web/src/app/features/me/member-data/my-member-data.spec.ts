import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { MyConsentsResponse, MyMemberDataResponse } from '@vm-web/shared';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';

import accounting from '../../../../../public/translate/de-DE/accounting.scope.json';
import global from '../../../../../public/translate/de-DE/global.json';
import me from '../../../../../public/translate/de-DE/me.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiProblem } from '../../../core/api/api-problem';
import { ApiClient } from '../../../core/api/api-client';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { MyMemberData } from './my-member-data';

registerLocaleData(localeDe);

const PHOTO = '01900000-0000-7000-8000-000000000601';
const ACCESS = '01900000-0000-7000-8000-000000000602';

const data: MyMemberDataResponse = {
  member: {
    id: '01900000-0000-7000-8000-000000000603',
    memberNumber: '0042',
    firstName: 'Anna',
    lastName: 'Daten',
    birthDate: '1990-03-03',
    gender: null,
    email: 'anna@example.org',
    phone: null,
    mobile: null,
    street: 'Hauptstraße 1',
    postalCode: '74388',
    city: 'Talheim',
    entryDate: '2005-01-01',
  },
  iban: null,
  status: 'Aktiv',
  membership: { model: 'Einzelmitgliedschaft', since: '2005-01-01', group: false, annualFeeCents: 3600 },
  activeYears: 18,
  memberYears: 21,
  qualifications: [],
  honors: [{ name: 'Silberne Ehrennadel', awardedOn: '2020-06-14' }],
  offices: [],
  accountPermission: { granted: true, decidedOn: '2024-01-01' },
  openChangeRequests: [],
  today: '2026-12-01',
};

const consents: MyConsentsResponse = {
  items: [
    { type: { id: PHOTO, name: 'Fotos', effects: ['photo-list'] }, state: 'granted', decidedOn: '2026-01-01', form: 'paper', grantedBy: null, recordedBy: null, textValidFrom: null, newerText: false, history: [], text: 'Fotos zeigen', selfDecidable: true },
    { type: { id: ACCESS, name: 'Konto in VM-Web', effects: ['account-access'] }, state: 'granted', decidedOn: '2024-01-01', form: 'paper', grantedBy: null, recordedBy: null, textValidFrom: null, newerText: false, history: [], text: null, selfDecidable: false },
  ],
  canDecide: true,
  today: '2026-12-01',
};

async function render({ linked = true, canClaim = true, iban = null as string | null } = {}) {
  setViewportWidth(1440);
  const post = vi.fn((url: string) => of(url.includes('decide') ? consents : { items: [] }));
  const postVoid = vi.fn(() => of(undefined));
  const api = {
    get: (url: string) => {
      if (url.endsWith('/member-data')) return linked ? of({ ...data, iban }) : throwError(() => new ApiProblem(404, 'no-member-linked'));
      if (url.endsWith('/member-consents')) return of(consents);
      return of({ items: [] });
    },
    post,
    postVoid,
  };
  await TestBed.configureTestingModule({
    imports: [
      MyMemberData,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'me/de-DE': me, 'accounting/de-DE': accounting },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [{ provide: ApiClient, useValue: api }, { provide: AccountingCountStore, useValue: { canClaim: signal(canClaim) } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MyMemberData);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, post, postVoid };
}

describe('MyMemberData (V-24, V-29, V-30)', () => {
  it('shows the own data, membership and the years', async () => {
    const { el } = await render();
    const text = el.textContent ?? '';
    expect(text).toContain('Anna Daten');
    expect(text).toContain('Einzelmitgliedschaft seit 01.01.2005');
    expect(text).toContain('36,00 € im Jahr');
    expect(text).toContain('21 als Mitglied, davon 18 aktiv');
    expect(text).toContain('Silberne Ehrennadel');
  });

  it('lets the member switch own consents but not the account permission', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('vm-switch')).toHaveLength(1);
    expect(el.textContent).toContain('Erteilt');
  });

  it('sends only changed fields as a change request', async () => {
    const { fixture, post } = await render();
    const component = fixture.componentInstance as unknown as { startChange(): void; setDraft(f: string, v: string): void; submit(): void };
    component.startChange();
    component.setDraft('city', 'Neustadt');
    component.setDraft('phone', '0123');
    component.submit();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/me/change-requests/create'), { changes: { phone: '0123', city: 'Neustadt' }, validFrom: '2026-12-01', message: null }, expect.anything());
  });

  it('saves the own IBAN when the field is left and deletes it when it is empty (BU-20)', async () => {
    const { fixture, el, postVoid } = await render({ iban: 'DE89370400440532013000' });
    const input = el.querySelector<HTMLInputElement>('vm-my-iban input') as HTMLInputElement;
    expect(input.value).toBe('DE89 3704 0044 0532 0130 00');
    const enter = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      await fixture.whenStable();
    };
    await enter('DE89 3704 0044 0532 0130 01');
    expect(postVoid).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(el.textContent).toContain('Diese IBAN ist ungültig.');
    await enter('gb82west12345698765432');
    expect(postVoid).toHaveBeenLastCalledWith(expect.stringContaining('/me/member-data/set-iban'), { iban: 'GB82 WEST 1234 5698 7654 32' });
    await enter('');
    expect(postVoid).toHaveBeenLastCalledWith(expect.stringContaining('/me/member-data/set-iban'), { iban: null });
  });

  it('asks for an IBAN only where claims are possible, but always shows a stored one (BU-20)', async () => {
    expect((await render({ canClaim: false })).el.querySelector('vm-my-iban')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render({ canClaim: false, iban: 'DE89370400440532013000' })).el.querySelector('vm-my-iban')).not.toBeNull();
  });

  it('explains when no member is linked', async () => {
    const { el } = await render({ linked: false });
    expect(el.textContent).toContain('noch kein Mitglied verknüpft');
  });
});
