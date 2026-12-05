import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { MyConsentsResponse, MyMemberDataResponse } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import me from '../../../../../public/translate/de-DE/me.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiProblem } from '../../../core/api/api-problem';
import { ApiClient } from '../../../core/api/api-client';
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

async function render(linked = true) {
  setViewportWidth(1440);
  const post = vi.fn((url: string) => of(url.includes('decide') ? consents : { items: [] }));
  const api = {
    get: (url: string) => {
      if (url.endsWith('/member-data')) return linked ? of(data) : throwError(() => new ApiProblem(404, 'no-member-linked'));
      if (url.endsWith('/member-consents')) return of(consents);
      return of({ items: [] });
    },
    post,
  };
  await TestBed.configureTestingModule({
    imports: [
      MyMemberData,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'me/de-DE': me },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [{ provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MyMemberData);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, post };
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

  it('explains when no member is linked', async () => {
    const { el } = await render(false);
    expect(el.textContent).toContain('noch kein Mitglied verknüpft');
  });
});
