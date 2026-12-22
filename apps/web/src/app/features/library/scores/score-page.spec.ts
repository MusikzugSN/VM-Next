import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ScoreCompletenessResponse, ScoreSheetsResponse } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import library from '../../../../../public/translate/de-DE/library.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { LibraryOptions } from '../library-options';
import { LibraryScorePage, sheetsOutsideLineup } from './score-page';

const id = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const BAND = { id: id(900), name: 'Hauptorchester' };
const voice = (n: number, instrument = 500) => ({ id: id(n), name: `Stimme ${n}`, instrumentId: id(instrument) });
const sheet = (n: number, instrument?: number): ScoreSheetsResponse['items'][number] => ({ sheetId: id(100 + n), voice: voice(n, instrument), pageCount: 2, approvedAt: '2026-01-01T00:00:00.000Z', uploadedBy: null });
const inLineup = (n: number, status: 'present' | 'missing' | 'substituted'): ScoreCompletenessResponse['voices'][number] => ({ voice: voice(n), status, sheetId: status === 'present' ? id(100 + n) : null, substitute: status === 'substituted' ? voice(9) : null });
const withoutLineup: ScoreCompletenessResponse = { ensemble: BAND, summary: { total: 0, present: 0, substituted: 0 }, voices: [] };
const names = new Map([[id(500), 'Trompete'], [id(501), 'Horn']]);

describe('sheetsOutsideLineup (N-6, N-9)', () => {
  it('lists every sheet without lineup, grouped by instrument', () => {
    expect(sheetsOutsideLineup([sheet(1), sheet(2, 501), sheet(3)], withoutLineup, names).map((g) => [g.name, g.sheets.length])).toEqual([['Trompete', 2], ['Horn', 1]]);
  });

  it('leaves out the voices of the lineup, but keeps a sheet that only serves as substitute', () => {
    const voices = [inLineup(1, 'present'), inLineup(2, 'substituted')];
    expect(sheetsOutsideLineup([sheet(1)], { voices }, names)).toEqual([]);
    expect(sheetsOutsideLineup([sheet(1), sheet(9)], { voices }, names).flatMap((g) => g.sheets.map((s) => s.voice.id))).toEqual([id(9)]);
  });
});

describe('LibraryScorePage (N-6)', () => {
  async function render(completeness: ScoreCompletenessResponse, canSetLineup: boolean, sheets: ScoreSheetsResponse['items'] | null = [1, 2, 3, 4, 5].map((n) => sheet(n))) {
    const api = {
      get: (url: string) => {
        if (url.endsWith('/completeness')) return of(completeness);
        if (url.endsWith('/sheets')) return sheets === null ? throwError(() => new Error('offline')) : of({ items: sheets, pendingUploadCount: 0 });
        if (url.endsWith('/folders')) return of({ items: [] });
        if (url.includes('voice')) return of({ groups: [{ instrument: { id: id(500), name: 'Trompete' }, voices: [] }] });
        return of({ id: id(1), title: 'Böhmischer Traum', composer: null, publisher: null, durationSeconds: null, tags: [], customFields: {} });
      },
    };
    await TestBed.configureTestingModule({
      imports: [LibraryScorePage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'library/de-DE': library }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [
        provideRouter([]),
        { provide: ApiClient, useValue: api },
        { provide: LibraryOptions, useValue: { ensembles: () => [BAND], fields: () => [], fieldsLoaded: () => false } },
        { provide: SessionStore, useValue: { can: (permission: string, ensembleId?: string) => permission.startsWith('score') || (canSetLineup && permission === 'ensemble.print-setup' && ensembleId === BAND.id) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(LibraryScorePage);
    fixture.componentRef.setInput('scoreId', id(1));
    fixture.componentRef.setInput('tab', 'voices');
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists the existing sheets without lineup and links the place to set it', async () => {
    const el = await render(withoutLineup, true);
    expect(el.textContent).toContain('Vorhandene Stimmen');
    expect(el.querySelectorAll('li vm-sheet-actions')).toHaveLength(5);
    expect([...el.querySelectorAll('a')].find((a) => a.textContent === 'Besetzung festlegen')?.getAttribute('href')).toBe(`/library/print-setup/${BAND.id}`);
  });

  it('names whom to ask without the permission', async () => {
    const el = await render(withoutLineup, false);
    expect(el.textContent).toContain('Wende dich an die Notenwart:in.');
    expect(el.textContent).not.toContain('Besetzung festlegen');
  });

  it('shows further voices next to the lineup', async () => {
    const el = await render({ ensemble: BAND, summary: { total: 1, present: 1, substituted: 0 }, voices: [inLineup(1, 'present')] }, false, [sheet(1), sheet(2)]);
    expect(el.textContent).toContain('Weitere Stimmen');
    expect(el.querySelectorAll('li vm-sheet-actions')).toHaveLength(2);
  });

  it('offers a retry when the sheets could not be loaded', async () => {
    const el = await render({ ensemble: BAND, summary: { total: 1, present: 1, substituted: 0 }, voices: [inLineup(1, 'present')] }, false, null);
    expect(el.querySelector('vm-section-problem button')?.textContent).toContain('Erneut versuchen');
    expect(el.textContent).not.toContain('Weitere Stimmen');
  });
});
