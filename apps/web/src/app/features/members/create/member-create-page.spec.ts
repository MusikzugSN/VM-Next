import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { MemberCreateFormResponse } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { ApiProblem } from '../../../core/api/api-problem';
import { familyMembership } from '../membership/membership-fixture';
import { MemberCreatePage } from './member-create-page';

registerLocaleData(localeDe);

const form: MemberCreateFormResponse = {
  ensembles: [],
  statuses: [{ key: 'active', name: 'Aktiv' }],
  defaultStatusKey: 'active',
  nextMemberNumber: '0013',
  today: '2026-12-01',
  models: familyMembership().models,
  defaultModelKey: 'active',
  customFields: [],
};

async function render(full = false, canJoin = true) {
  setViewportWidth(1440);
  const posts: Array<{ url: string; body: unknown }> = [];
  const api = {
    get: (url: string) => of(url.endsWith('/create-form') ? form : { items: [] }),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return full ? throwError(() => new ApiProblem(409, 'membership-limit-exceeded', [{ path: '/occupancy/adults', code: 'too_big' }])) : of({ id: '01900000-0000-7000-8000-000000000201' });
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      MemberCreatePage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([{ path: '**', canActivate: [() => false], children: [] }]), { provide: ApiClient, useValue: api }, { provide: SessionStore, useValue: { can: () => canJoin } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MemberCreatePage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const [first, last] = [...el.querySelectorAll<HTMLInputElement>('input[type="text"]')];
  for (const [input, value] of [
    [first, 'Clara'],
    [last, 'Brandt'],
  ] as const) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
  await fixture.whenStable();
  const submit = async () => {
    el.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { el, posts, submit };
}

describe('MemberCreatePage – Mitgliedschaft (V-11)', () => {
  it('offers joining an existing membership only with member.write', async () => {
    expect((await render()).el.querySelectorAll('input[name="membership-mode"]')).toHaveLength(2);
    TestBed.resetTestingModule();
    expect((await render(false, false)).el.querySelectorAll('input[name="membership-mode"]')).toHaveLength(0);
  });

  it('creates the member with a new membership of the suggested model', async () => {
    const { el, posts, submit } = await render();
    expect(el.textContent).toContain('Neue Mitgliedschaft');
    await submit();
    expect(posts[0]?.body).toMatchObject({ firstName: 'Clara', lastName: 'Brandt', membership: { kind: 'new', modelKey: 'active' } });
  });

  it('names an empty required field before anything is sent (V-3)', async () => {
    const { el, posts, submit } = await render();
    const last = [...el.querySelectorAll<HTMLInputElement>('input[type="text"]')][1];
    last.value = '';
    last.dispatchEvent(new Event('input'));
    await submit();
    expect(el.textContent).toContain('Dieses Feld ist ein Pflichtfeld.');
    expect(posts).toEqual([]);
  });

  it('creates a member without birth date and address (V-1)', async () => {
    const { el, posts, submit } = await render(false);
    const birthDate = el.querySelector<HTMLInputElement>('[data-section="field-birthDate"]');
    expect(birthDate?.value).toBe('');
    await submit();
    expect(posts).toHaveLength(1);
  });

  it('suggests an own membership when the chosen group is full', async () => {
    const { el, submit } = await render(true);
    await submit();
    expect(el.textContent).toContain('Die gewählte Mitgliedschaft ist voll.');
  });
});
