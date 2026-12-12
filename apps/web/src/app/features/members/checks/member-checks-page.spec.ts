import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { DataQualityResponse, YearEndResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { ANNA, tomCase } from '../membership/membership-fixture';
import { MemberChecksPage } from './member-checks-page';

registerLocaleData(localeDe);

const outgrown = { ...tomCase, id: tomCase.id.replace('limit-exceeded', 'model-outgrown').replace('2027-01-01', '2026-11-15'), kind: 'model-outgrown' as const, current: true, referenceDay: '2026-11-15', values: { model: 'Jugend', age: 19, successor: 'Aktiv' }, actions: [] };
const yearEnd = (active: boolean): YearEndResponse => ({ active, activeFrom: '2026-10-01', referenceDay: '2027-01-01', today: '2026-11-15', items: active ? [outgrown, tomCase] : [outgrown] });
const quality: DataQualityResponse = { items: [{ id: `missing-fields.${ANNA}`, kind: 'missing-fields', member: { id: ANNA, name: 'Anna Becker' }, fields: ['birthDate', 'city'], target: 'master-data' }] };

async function render(section?: string, active = true) {
  setViewportWidth(1440);
  const posts: Array<{ url: string; body: unknown }> = [];
  const api = {
    get: (url: string) => {
      if (url.endsWith('/year-end')) return of(yearEnd(active));
      if (url.endsWith('/data-quality')) return of(quality);
      if (url.endsWith('/nav-counts')) return of({ tasks: 2 });
      return of({ items: [] });
    },
    post: (url: string, body: unknown) => {
      posts.push({ url, body });
      return of({ ...yearEnd(true), items: [outgrown] });
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      MemberChecksPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MemberChecksPage);
  if (section) fixture.componentRef.setInput('section', section);
  await fixture.whenStable();
  return { fixture, posts, el: fixture.nativeElement as HTMLElement };
}

describe('MemberChecksPage (V-13, V-42)', () => {
  it('shows current violations first and the year-end cases with fee and suggestions', async () => {
    const { el } = await render();
    expect(el.querySelector('h1')?.textContent).toContain('Satzungsverstöße');
    const headings = [...el.querySelectorAll('h2')].map((h) => h.textContent?.trim());
    expect(headings).toEqual(['Jetzt', 'Zum Stichtag 01.01.2027']);
    const [now, upcoming] = [...el.querySelectorAll('section')];
    expect(now.textContent).toContain('Tom Becker ist 19 und zu alt für das Modell Jugend.');
    expect(upcoming.textContent).toContain('Grenze überschritten');
    expect(upcoming.textContent).toContain('Tom Becker wird 18');
    expect(upcoming.textContent).toMatch(/60\s€ bei eigener Mitgliedschaft/);
    expect(upcoming.textContent).toContain('Ausnahme „in Ausbildung“');
    expect(el.textContent).toContain('0 jetzt · 1 zum Stichtag');
    expect(el.textContent).toContain('1 jetzt · 0 zum Stichtag');
  });

  it('runs a suggestion by click', async () => {
    const { el, fixture, posts } = await render();
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Ausnahme'))?.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(posts[0]?.body).toEqual({ action: 'training-exception' });
    expect(el.textContent).toContain('Zum Stichtag ändert sich nichts.');
  });

  it('shows current violations all year and tells when the year-end check starts', async () => {
    const { el } = await render(undefined, false);
    expect(el.textContent).toContain('zu alt für das Modell Jugend');
    expect(el.textContent).toContain('Der Jahreswechsel wird ab 01.10.2026 geprüft.');
  });

  it('lists data quality issues with a jump target', async () => {
    const { el } = await render('data-quality');
    const row = el.querySelector('tbody tr');
    expect(row?.textContent).toContain('Fehlende Angaben');
    expect(row?.textContent).toContain('Fehlende Angaben: Geburtsdatum, Ort');
    expect(row?.querySelector('a')?.getAttribute('href')).toBe(`/members/${ANNA}`);
  });
});
