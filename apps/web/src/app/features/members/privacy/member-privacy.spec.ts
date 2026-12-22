import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ChangeRequestList, MemberAccountResponse, MemberConsentsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { MemberPrivacy } from './member-privacy';
import { downloadOptions } from '../../../shared/ui/download-menu.testing';

registerLocaleData(localeDe);

const ID = '01900000-0000-7000-8000-000000000501';
const PHOTO = '01900000-0000-7000-8000-000000000502';
const REQUEST = '01900000-0000-7000-8000-000000000503';

const consents = (needsGuardian: boolean): MemberConsentsResponse => ({
  items: [
    {
      type: { id: PHOTO, name: 'Fotos', effects: ['photo-list'] },
      state: 'granted',
      decidedOn: '2026-05-01',
      form: 'paper',
      grantedBy: needsGuardian ? 'Mutter Daten' : null,
      recordedBy: 'Sandra',
      textValidFrom: '2026-01-01',
      newerText: true,
      history: [],
    },
  ],
  needsGuardian,
  guardians: needsGuardian ? ['Mutter Daten'] : [],
  today: '2026-12-01',
});

const account = (over: Partial<MemberAccountResponse> = {}): MemberAccountResponse => ({
  state: 'none',
  permission: { granted: false, decidedOn: null, form: null },
  account: null,
  pending: null,
  idp: { kind: 'pocket-id', managed: false, invites: [], adminUrl: 'https://id.example.org/settings/admin/users', host: 'id.example.org' },
  proposal: { firstName: 'Anna', lastName: 'Daten', email: 'anna@example.org', username: 'anna.daten' },
  canWrite: true,
  ...over,
});

const changes: ChangeRequestList = {
  items: [
    {
      id: REQUEST,
      member: { id: ID, name: 'Anna Daten' },
      changes: [{ field: 'city', before: 'Altstadt', after: 'Neustadt' }],
      validFrom: '2026-12-01',
      message: 'Umgezogen',
      state: 'open',
      reason: null,
      createdAt: '2026-11-30T10:00:00.000Z',
      decidedBy: null,
      decidedAt: null,
      canWrite: true,
    },
  ],
};

async function render(options: { needsGuardian?: boolean; account?: MemberAccountResponse; result?: string; answers?: Record<string, unknown> } = {}) {
  setViewportWidth(1440);
  const responses: Array<[string, unknown]> = [
    ['/consents', consents(options.needsGuardian ?? false)],
    ['/account', options.account ?? account()],
    ['/change-requests', changes],
  ];
  const post = vi.fn<(url: string, body?: unknown) => unknown>((url) => of(Object.entries(options.answers ?? {}).find(([suffix]) => url.endsWith(suffix))?.[1] ?? changes.items[0]));
  const api = { get: (url: string) => of(responses.find(([suffix]) => url.endsWith(suffix))?.[1]), post };
  await TestBed.configureTestingModule({
    imports: [
      MemberPrivacy,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }, { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(options.result ? { account: options.result } : {}) } } }],
  }).compileComponents();
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(MemberPrivacy);
  fixture.componentRef.setInput('memberId', ID);
  fixture.componentRef.setInput('name', 'Anna Daten');
  fixture.componentRef.setInput('canWrite', true);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, post };
}

const button = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;

describe('MemberPrivacy (V-22, V-24, V-27, V-28, V-30)', () => {
  it('shows consents, a newer text and the guardian hint below 16', async () => {
    const { el } = await render({ needsGuardian: true });
    const text = el.textContent ?? '';
    expect(text).toContain('Fotos');
    expect(text).toContain('Am 01.05.2026 (Papier)');
    expect(text).toContain('durch Mutter Daten');
    expect(text).toContain('Es gibt einen neueren Text');
    expect(text).toContain('jünger als 16');
  });

  it('asks for the permission before an account can be created', async () => {
    const { el } = await render();
    expect(el.textContent).toContain('Liegt nicht vor');
    expect(el.textContent).toContain('erst anlegen, wenn die Erlaubnis vorliegt');
    const create = button(el, 'Konto anlegen');
    expect(create?.disabled || create?.getAttribute('aria-disabled') === 'true').toBe(true);
    expect(button(el, 'Erlaubnis hinzufügen')).toBeTruthy();
  });

  it('shows the invitation link once after coming back from the identity server', async () => {
    const { fixture, el, post } = await render({ result: 'created', answers: { '/take-idp-invite': { inviteLink: 'https://idp.test/recover' } } });
    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('vm-account-card [role="status"]')?.textContent).toContain('Das Konto ist angelegt.');
    expect(el.querySelector<HTMLInputElement>('vm-account-card input[readonly]')?.value).toBe('https://idp.test/recover');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('says why no account was created and offers to try again', async () => {
    const granted = { granted: true, decidedOn: '2026-05-01', form: 'paper' as const };
    const { el, post } = await render({ result: 'cancelled', account: account({ state: 'none', permission: granted }) });
    expect(el.querySelector('vm-account-card [role="alert"]')?.textContent).toContain('abgebrochen');
    expect(button(el, 'Erneut versuchen')).toBeDefined();
    expect(post).not.toHaveBeenCalled();
  });

  it('offers lock and unlink for an active account', async () => {
    const { el } = await render({
      account: account({
        state: 'active',
        permission: { granted: true, decidedOn: '2026-02-01', form: 'paper' },
        account: { userId: ID, name: 'Anna', email: 'anna@example.org', lastLoginAt: null, linkedAt: null },
      }),
    });
    expect(el.textContent).toContain('Liegt vor seit 01.02.2026');
    expect(button(el, 'Konto sperren')).toBeTruthy();
    expect(button(el, 'Verknüpfung lösen')).toBeTruthy();
    expect(button(el, 'Konto anlegen')).toBeUndefined();
  });

  it('shows change requests with before and after and applies them', async () => {
    const { el, post } = await render();
    expect(el.textContent).toContain('Altstadt');
    expect(el.textContent).toContain('Neustadt');
    button(el, 'Annehmen')?.click();
    expect(post).toHaveBeenCalledWith(expect.stringContaining(`/requests/changes/${REQUEST}/apply`), {}, expect.anything());
  });

  it('links the data export as PDF and JSON', async () => {
    const { fixture } = await render();
    const links = downloadOptions(fixture).map((option) => option.href);
    expect(links).toEqual([expect.stringMatching(new RegExp(`/members/${ID}/data-export\\?format=pdf$`)), expect.stringMatching(/format=json$/)]);
  });
});
