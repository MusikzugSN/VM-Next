import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { StatuteVersionDetails, StatuteVersionItem } from '@vm-web/shared';
import axe from 'axe-core';
import { of } from 'rxjs';

import global from '../../../../../../public/translate/de-DE/global.json';
import members from '../../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../../test-setup';
import { ApiClient } from '../../../../core/api/api-client';
import { STATUTE_FIXTURE } from './statute-fixture';
import { defaultVersion, StatuteSettings, tomorrow } from './statute-settings';

registerLocaleData(localeDe);

const PLANNED = '01900000-0000-7000-8000-000000000001';
const CURRENT = '01900000-0000-7000-8000-000000000002';

const items: StatuteVersionItem[] = [
  { id: PLANNED, validFrom: '2099-01-01', state: 'planned', note: 'JHV 14.03.2026' },
  { id: CURRENT, validFrom: '2024-01-01', state: 'current', note: null },
];

const planned: StatuteVersionDetails = {
  ...items[0],
  content: { ...STATUTE_FIXTURE, models: STATUTE_FIXTURE.models.map((m) => (m.key === 'active' ? { ...m, annualFeeCents: 6600 } : m)) },
  previous: { validFrom: '2024-01-01', content: STATUTE_FIXTURE },
};
const current: StatuteVersionDetails = { ...items[1], content: STATUTE_FIXTURE, previous: null };

function fakeApi() {
  const posts: Array<{ url: string; body: unknown }> = [];
  return {
    posts,
    get: (url: string) => of(url.endsWith('/versions') ? { items } : url.includes(PLANNED) ? planned : current),
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return of(planned);
    },
    postVoid: () => of(undefined),
  };
}

async function render() {
  setViewportWidth(1440);
  const api = fakeApi();
  await TestBed.configureTestingModule({
    imports: [
      StatuteSettings,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [
      { provide: ApiClient, useValue: api },
      { provide: LOCALE_ID, useValue: 'de-DE' },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(StatuteSettings);
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
  return { fixture, api, el: fixture.nativeElement as HTMLElement };
}

const button = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement;

describe('StatuteSettings (V-46, V-10)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('opens the planned version for editing and marks what changed', async () => {
    const { el, fixture } = await render();
    const text = el.textContent ?? '';
    expect(text).toContain('Du bearbeitest die Fassung ab 01.01.2099');
    expect(text).toContain('geändert');
    expect(text.replace(/\s/g, ' ')).toContain('vorher 60 €');
    expect(button(el, 'Fassung speichern')).toBeTruthy();
    const results = await axe.run(el, { rules: { region: { enabled: false } } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
    fixture.destroy();
  });

  it('saves the edited content as a whole', async () => {
    const { el, api, fixture } = await render();
    const fee = el.querySelector<HTMLInputElement>('input[aria-label="Beitrag pro Jahr für Aktiv in Euro"]');
    if (!fee) throw new Error('fee input missing');
    fee.value = '70,50';
    fee.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    button(el, 'Fassung speichern').click();
    await fixture.whenStable();
    expect(api.posts).toHaveLength(1);
    expect(api.posts[0].url).toBe(`/internal/v1/member-settings/statute/${PLANNED}/save`);
    const body = api.posts[0].body as typeof planned;
    expect(body.content.models[0].annualFeeCents).toBe(7050);
    expect(body).toMatchObject({ validFrom: '2099-01-01', note: 'JHV 14.03.2026' });
  });

  it('does not send invalid input', async () => {
    const { el, api, fixture } = await render();
    const fee = el.querySelector<HTMLInputElement>('input[aria-label="Beitrag pro Jahr für Aktiv in Euro"]');
    if (!fee) throw new Error('fee input missing');
    fee.value = 'viel';
    fee.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    button(el, 'Fassung speichern').click();
    await fixture.whenStable();
    expect(api.posts).toEqual([]);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Bitte prüfe die markierten Angaben.');
    expect(fee.getAttribute('aria-invalid')).toBe('true');
  });

  it('shows versions in effect read-only', async () => {
    const { el, fixture } = await render();
    const select = el.querySelector<HTMLSelectElement>('#statute-version');
    if (!select) throw new Error('version select missing');
    select.value = CURRENT;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(el.textContent).toContain('Diese Fassung gilt schon');
    expect(button(el, 'Fassung speichern')).toBeUndefined();
    expect(el.querySelector('input[aria-label="Beitrag pro Jahr für Aktiv in Euro"]')).toBeNull();
  });
});

describe('statute settings helpers', () => {
  it('opens the planned version first, then the current one', () => {
    expect(defaultVersion(items)).toBe(PLANNED);
    expect(defaultVersion([items[1]])).toBe(CURRENT);
    expect(defaultVersion([])).toBeNull();
  });

  it('computes tomorrow in local time, across month ends', () => {
    expect(tomorrow(new Date(2026, 11, 31, 23, 30))).toBe('2027-01-01');
    expect(tomorrow(new Date(2027, 1, 28, 8))).toBe('2027-03-01');
  });
});
