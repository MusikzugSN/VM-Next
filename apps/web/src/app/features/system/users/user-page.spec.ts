import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, Subject } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import system from '../../../../../public/translate/de-DE/system.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { VoiceContextStore } from '../../../core/voices/voice-context.store';
import { UserPage } from './user-page';

const USER_ID = '0190a000-0000-7000-8000-000000000001';
const voices = [1, 2, 3].map((n) => ({ id: `v${n}`, name: `Horn ${n}` }));

describe('UserPage (S-1, R-6)', () => {
  const answers: Subject<unknown>[] = [];
  const postVoid = vi.fn<(...args: unknown[]) => unknown>(() => {
    const answer = new Subject<unknown>();
    answers.push(answer);
    return answer;
  });

  beforeEach(() => {
    postVoid.mockClear();
    answers.length = 0;
  });

  async function render(own: typeof voices = []) {
    const user = {
      id: USER_ID,
      name: 'Clara Brandt',
      email: null,
      status: 'active',
      isAdmin: false,
      canBeDemoted: true,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      memberships: [{ ensemble: { id: 'e1', name: 'Blasorchester' }, role: { id: 'r1', name: 'Vereinsverwaltung' } }],
      voices: own,
    };
    TestBed.configureTestingModule({
      imports: [UserPage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'system/de-DE': system }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [
        provideRouter([]),
        { provide: ApiClient, useValue: { postVoid, get: (url: string) => of(url.endsWith('/details') ? user : { ensembles: [], roles: [{ id: 'r1', name: 'Vereinsverwaltung' }] }) } },
        { provide: SessionStore, useValue: { can: () => true, user: () => null } },
        { provide: VoiceContextStore, useValue: { options: () => [{ instrument: { id: 'i1', name: 'Horn' }, voices }] } },
      ],
    });
    const fixture = TestBed.createComponent(UserPage);
    fixture.componentRef.setInput('userId', USER_ID);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('sends the final choice when voices are clicked quickly', async () => {
    const { el, fixture } = await render();
    for (const chip of el.querySelectorAll<HTMLButtonElement>('button[vm-chip]')) chip.click();
    expect(postVoid.mock.calls.map(([, body]) => body)).toEqual([{ voiceIds: ['v1'] }]);
    answers[0].next(undefined);
    await fixture.whenStable();
    expect(postVoid.mock.calls.at(-1)?.[1]).toEqual({ voiceIds: ['v1', 'v2', 'v3'] });
  });

  it('keeps the order of the voices when one is added', async () => {
    const { el } = await render([voices[2], voices[0]]);
    el.querySelectorAll<HTMLButtonElement>('button[vm-chip]')[1].click();
    expect(postVoid.mock.calls.at(-1)?.[1]).toEqual({ voiceIds: ['v3', 'v1', 'v2'] });
  });

  it('names the role and the admin switch differently', async () => {
    const { el } = await render();
    expect(el.querySelector('select')?.textContent).toContain('Vereinsverwaltung');
    expect(el.querySelector('#h-admin')?.textContent).toBe('Systemadmin');
    expect(el.querySelector('[aria-labelledby="h-memberships"] vm-switch')).toBeNull();
  });
});
