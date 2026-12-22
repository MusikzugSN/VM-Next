import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ExitPreviewResponse, MemberEnsemblesResponse, MemberHeaderResponse, MemberMasterDataResponse, StatusHistoryResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { MemberPage } from './member-page';

registerLocaleData(localeDe);

const ID = '01900000-0000-7000-8000-000000000001';
const ENSEMBLE = '01900000-0000-7000-8000-000000000002';

const header = (canWrite: boolean): MemberHeaderResponse => ({
  id: ID,
  memberNumber: '0012',
  name: 'Anna Becker',
  age: 35,
  entryDate: '2009-03-01',
  status: { key: 'active', name: 'Aktiv' },
  exit: null,
  ensembles: [{ id: ENSEMBLE, name: 'Hauptorchester' }],
  account: 'active',
  missingRequired: false,
  canWrite,
  canDelete: false,
});

const masterData: MemberMasterDataResponse = {
  id: ID,
  memberNumber: '0012',
  firstName: 'Anna',
  lastName: 'Becker',
  birthDate: '1991-07-02',
  gender: 'female',
  email: 'anna@example.org',
  phone: null,
  mobile: null,
  street: null,
  postalCode: null,
  city: 'Talheim',
  entryDate: '2009-03-01',
  isMinor: false,
  guardians: [],
  wards: [{ id: '01900000-0000-7000-8000-000000000003', name: 'Tom Becker' }],
  emergencyContacts: [{ name: 'Jan Becker', phone: '0151', relation: 'Ehepartner' }],
  customFieldDefinitions: [],
  customFields: {},
};

const ensembles: MemberEnsemblesResponse = {
  items: [{ id: '01900000-0000-7000-8000-000000000004', ensemble: { id: ENSEMBLE, name: 'Hauptorchester' }, validFrom: '2009-03-01', validTo: null, own: true }],
  options: [{ id: ENSEMBLE, name: 'Hauptorchester', depth: 0 }],
};

const history: StatusHistoryResponse = {
  items: [{ id: '01900000-0000-7000-8000-000000000005', status: { key: 'active', name: 'Aktiv' }, validFrom: '2009-03-01', validTo: null, exitReason: null, noticeDate: null, deviationReason: null }],
  statuses: [{ key: 'active', name: 'Aktiv' }, { key: 'passive', name: 'Passiv' }],
  minValidFrom: '2009-03-02',
};

const preview: ExitPreviewResponse = {
  today: '2026-12-01',
  noticeDate: '2026-11-30',
  earliestExitDate: '2027-03-31',
  minExitDate: '2009-03-01',
  notice: { amount: 6, unit: 'weeks', until: 'quarter-end' },
  reasons: [{ key: 'relocation', name: 'Umzug', requiresNotice: true }],
  account: { status: 'active', name: 'anna' },
  alreadyExited: false,
};

function fakeApi(canWrite: boolean) {
  const posts: Array<{ url: string; body: unknown }> = [];
  const responses: Array<[string, unknown]> = [
    ['/header', header(canWrite)],
    ['/master-data', masterData],
    ['/ensembles', ensembles],
    ['/status-history', history],
    ['/exit-preview', preview],
  ];
  return {
    posts,
    get: (url: string) => of(responses.find(([suffix]) => url.endsWith(suffix))?.[1]),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return of(history);
    },
    postVoid: () => of(undefined),
  };
}

const settle = async (fixture: { whenStable(): Promise<unknown> }, ms = 0) => {
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, ms));
  await fixture.whenStable();
};

async function render(canWrite = true) {
  setViewportWidth(1440);
  const api = fakeApi(canWrite);
  await TestBed.configureTestingModule({
    imports: [
      MemberPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MemberPage);
  fixture.componentRef.setInput('memberId', ID);
  await settle(fixture);
  return { fixture, api, el: fixture.nativeElement as HTMLElement };
}

const button = (root: ParentNode, text: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement | undefined;

const setValue = (input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string, event = 'change') => {
  input.value = value;
  input.dispatchEvent(new Event(event));
};

describe('MemberPage (V-2 bis V-6, V-8)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows head, master data, relations, ensembles and status', async () => {
    const { el } = await render();
    const text = el.textContent ?? '';
    expect(text).toContain('Anna Becker');
    expect(text).toContain('Nr. 0012');
    expect(text).toContain('Zugang aktiv');
    expect(text).toContain('Tom Becker');
    expect(text).toContain('Jan Becker');
    expect(text).toContain('seit 01.03.2009');
    expect(text.match(/Diese Pflichtangabe fehlt\./g)).toHaveLength(2);
    expect(button(el, 'Austritt erfassen')).toBeDefined();
    expect(button(el, 'Löschen')).toBeUndefined();
  });

  it('is read-only without member.write', async () => {
    const { el } = await render(false);
    expect(button(el, 'Austritt erfassen')).toBeUndefined();
    expect(button(el, 'Status ändern')).toBeUndefined();
    expect([...el.querySelectorAll('fieldset')].every((f) => f.disabled)).toBe(true);
  });

  it('warns about a shortened notice period and sends the reason', async () => {
    const { el, fixture, api } = await render();
    button(el, 'Austritt erfassen')?.click();
    await settle(fixture, 250);
    const dialog = document.body.querySelector('vm-exit-dialog') ? document.body : el;
    const dates = [...document.body.querySelectorAll<HTMLInputElement>('input[type="date"]')];
    const exitDate = dates.find((d) => d.value === '2027-03-31');
    expect(exitDate).toBeDefined();
    if (!exitDate) return;
    setValue(exitDate, '2026-12-31');
    await settle(fixture);
    expect(dialog.textContent).toContain('Kündigungsfrist der Satzung ist unterschritten');

    const textarea = document.body.querySelector('textarea') as HTMLTextAreaElement;
    setValue(textarea, 'Umzug ins Ausland', 'input');
    const reason = [...document.body.querySelectorAll('select')].find((s) => s.textContent?.includes('Umzug')) as HTMLSelectElement;
    setValue(reason, 'relocation');
    await settle(fixture);
    const submit = [...document.body.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].find((b) => b.textContent?.includes('Austritt erfassen'));
    submit?.click();
    await settle(fixture);
    expect(api.posts).toEqual([
      {
        url: `/internal/v1/members/${ID}/exit`,
        body: { noticeDate: '2026-11-30', exitDate: '2026-12-31', reasonKey: 'relocation', deviationReason: 'Umzug ins Ausland', lockAccount: true },
      },
    ]);
  });
});
