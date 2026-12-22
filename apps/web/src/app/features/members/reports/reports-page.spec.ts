import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { REPORT_GROUP_OF, REPORT_KEYS, type AssociationStatsResponse, type DevelopmentResponse, type VotingListResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { setViewportWidth } from '../../../../test-setup';
import { ApiClient } from '../../../core/api/api-client';
import { ReportsPage } from './reports-page';
import { downloadOptions } from '../../../shared/ui/download-menu.testing';

registerLocaleData(localeDe);

const ANNA = '01900000-0000-7000-8000-000000000001';
const counts = (female = 0, male = 0) => ({ female, male, diverse: 0, unknown: 0 });
const development: DevelopmentResponse = { complete: true, year: 2026, startCount: 241, endCount: 248, entries: 19, withoutEntryDate: 0, exits: 9, deaths: 3, net: 7, exitReasons: [{ key: 'relocation', name: 'Umzug', count: 4 }] };
const voting: VotingListResponse = {
  complete: false,
  date: '2027-03-13',
  minAge: 16,
  items: [{ member: { id: ANNA, name: 'Becker, Anna' }, status: 'Aktiv', birthDate: '1991-03-14' }],
  notListed: [{ reason: 'age', count: 41 }, { reason: 'status', count: 2 }],
};
const association: AssociationStatsResponse = {
  complete: true,
  date: '2027-01-01',
  groups: [
    { group: { min: 0, max: 18 }, active: counts(22, 14), passive: counts(3, 2), total: 41 },
    { group: { min: 19, max: null }, active: counts(1), passive: counts(), total: 1 },
  ],
  withoutBirthDate: { active: counts(), passive: counts(), total: 0 },
  totals: { active: counts(23, 14), passive: counts(3, 2), total: 42 },
};

async function render(report: string, query: { year?: string; date?: string } = {}) {
  setViewportWidth(1440);
  const gets: Array<{ url: string; query: unknown }> = [];
  const api = {
    get: (url: string, _schema: unknown, q?: unknown) => {
      gets.push({ url, query: q });
      if (url.endsWith('/catalog')) return of({ items: REPORT_KEYS.map((key) => ({ key, group: REPORT_GROUP_OF[key] })), complete: false, canHonors: true });
      if (url.endsWith('/development')) return of(development);
      if (url.endsWith('/voting-list')) return of(voting);
      if (url.endsWith('/association-stats')) return of(association);
      return of(null);
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      ReportsPage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'members/de-DE': members },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [provideRouter([]), { provide: ApiClient, useValue: api }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(ReportsPage);
  fixture.componentRef.setInput('report', report);
  if (query.year) fixture.componentRef.setInput('year', query.year);
  if (query.date) fixture.componentRef.setInput('date', query.date);
  await fixture.whenStable();
  return { fixture, gets, el: fixture.nativeElement as HTMLElement };
}

describe('ReportsPage (V-35 to V-43)', () => {
  it('groups the reports in the side navigation and links the honors list', async () => {
    const { el } = await render('development');
    const links = [...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim());
    expect(links).toEqual(['Mitgliederentwicklung', 'Altersstruktur', 'Stimmrechtsliste', 'Geburtstage & Jubiläen', 'Verbandsstatistik', 'Qualifikationsübersicht', 'Datenqualität', 'Ehrungen in den Aufgaben öffnen']);
    expect(el.querySelector('nav a[aria-current="page"]')?.textContent?.trim()).toBe('Mitgliederentwicklung');
  });

  it('shows the development of the chosen year with export links', async () => {
    const { el, gets, fixture } = await render('development', { year: '2025' });
    expect(gets.find((g) => g.url.endsWith('/development'))?.query).toEqual({ year: '2025' });
    const text = el.textContent ?? '';
    expect(text).toContain('Bestand 01.01.');
    expect(text).toContain('+19');
    expect(text).toContain('Veränderung +7');
    expect(text).toContain('Umzug');
    const pdf = downloadOptions(fixture).find((option) => option.format === 'pdf');
    expect(pdf?.href).toContain('/internal/v1/reports/development/export?format=pdf&year=2025');
  });

  it('lists voters and warns when the list is incomplete', async () => {
    const { el, gets } = await render('voting-list', { date: '2027-03-13' });
    expect(gets.find((g) => g.url.endsWith('/voting-list'))?.query).toEqual({ date: '2027-03-13' });
    const text = el.textContent ?? '';
    expect(text).toContain('Unvollständig');
    expect(text).toContain('1 stimmberechtigt (ab 16 Jahren)');
    expect(text).toMatch(/41 zu jung\s*·\s*2 /);
    expect(text).not.toMatch(/·\s*41/);
    expect(el.querySelector('tbody a')?.textContent).toBe('Becker, Anna');
  });

  it('labels the age groups of the association statistics', async () => {
    const { el } = await render('association-stats');
    const rows = [...el.querySelectorAll('tbody th')].map((th) => th.textContent?.trim());
    expect(rows).toEqual(['bis 18', 'ab 19', 'Gesamt']);
    expect(el.textContent).not.toContain('Unvollständig');
  });
});
