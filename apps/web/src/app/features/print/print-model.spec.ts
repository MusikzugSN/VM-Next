import type { PrintJob, PrintPlanResponse } from '@vm-web/shared';

import { chooseRoute, planScores, printQuery, sheetsLabel, statusChanges } from './print-model';

const options = { mode: 'all' as const, scoreIds: [], voiceIds: ['v1'], substitutes: 'fallback' as const, layout: 'standard' as const, voiceSet: 'chosen' as const };

describe('printQuery', () => {
  it('prints a whole folder', () => {
    expect(printQuery({ scope: 'folder', id: 'f1', title: 'Marschbuch' }, options)).toEqual({
      scope: 'folder',
      folderId: 'f1',
      voiceId: ['v1'],
      substitutes: 'fallback',
      layout: 'standard',
    });
  });

  it('prints a selection with the event as context', () => {
    expect(printQuery({ scope: 'event', id: 'e1', title: 'Konzert' }, { ...options, mode: 'selection', scoreIds: ['s1', 's2'] })).toMatchObject({
      scope: 'selection',
      eventId: 'e1',
      scoreIds: ['s1', 's2'],
    });
  });

  it('prints a selection from a list with its folder as context', () => {
    expect(printQuery({ scope: 'selection', id: '', title: 'Auswahl', scoreIds: ['s2', 's1'], folderId: 'f1' }, options)).toMatchObject({
      scope: 'selection',
      scoreIds: ['s2', 's1'],
      folderId: 'f1',
    });
  });

  it('prints the complete set of the chosen ensemble with copies instead of voices (D-9)', () => {
    const copies = new Map([
      ['0193f2a4-5b6c-7d8e-9f01-23456789abc1', 0],
      ['0193f2a4-5b6c-7d8e-9f01-23456789abc2', 3],
    ]);
    expect(printQuery({ scope: 'score', id: 's1', title: 'Marsch' }, { ...options, voiceSet: 'lineup', ensembleId: 'e1', copies })).toEqual({
      scope: 'score',
      scoreId: 's1',
      voiceSet: 'lineup',
      ensembleId: 'e1',
      copies: ['0193f2a4-5b6c-7d8e-9f01-23456789abc1:0', '0193f2a4-5b6c-7d8e-9f01-23456789abc2:3'],
      substitutes: 'fallback',
      layout: 'standard',
    });
  });

  it('ignores the selection mode for a single score', () => {
    expect(printQuery({ scope: 'score', id: 's1', title: 'Marsch' }, { ...options, mode: 'selection' })).toMatchObject({ scope: 'score', scoreId: 's1' });
  });
});

describe('chooseRoute (D-2, D-3)', () => {
  const base = { route: 'browser' as const, desktop: true, service: 'unknown' as const, browserChosen: false };

  it('always takes a running print service, also for small jobs', () => {
    expect(chooseRoute({ ...base, service: 'ready' })).toBe('service');
    expect(chooseRoute({ ...base, route: 'print-service', service: 'ready' })).toBe('service');
  });

  it('prints small jobs in the browser and warns for large ones without print service', () => {
    expect(chooseRoute({ ...base, service: 'unavailable' })).toBe('browser');
    expect(chooseRoute(base)).toBe('browser');
    expect(chooseRoute({ ...base, route: 'print-service', service: 'unavailable' })).toBe('fallback');
  });

  it('waits while the print service is asked', () => {
    expect(chooseRoute({ ...base, route: 'print-service', service: 'checking' })).toBeNull();
  });

  it('follows the explicit choice of the browser and opens PDFs on phones', () => {
    expect(chooseRoute({ ...base, service: 'ready', browserChosen: true })).toBe('browser');
    expect(chooseRoute({ ...base, desktop: false, service: 'ready' })).toBe('device');
  });
});

describe('sheetsLabel', () => {
  it.each([
    [1, 'simplex', 'print.sheets.single'],
    [3, 'simplex', 'print.sheets.simplex'],
    [1, 'duplex', 'print.sheets.duplexOne'],
    [2, 'duplex', 'print.sheets.duplex'],
  ] as const)('%i sheets %s → %s', (sheets, mode, key) => {
    expect(sheetsLabel(sheets, mode)).toEqual({ key, params: { sheets } });
  });
});

describe('planScores', () => {
  it('lists each score once in print order', () => {
    const doc = (scoreId: string, voice: string) => ({
      scoreId,
      number: null,
      title: scoreId,
      voice: { id: voice, name: voice, instrumentId: 'i' },
      kind: 'own' as const,
      pages: 1,
      mode: 'simplex' as const,
      paper: 'a4' as const,
      sheets: 1,
      cards: 1,
      copies: 1,
    });
    const plan: PrintPlanResponse = {
      totalPages: 3,
      pageLimit: 10,
      route: 'browser',
      layout: 'standard',
      march: null,
      rules: { source: null, items: [{ fromPages: 1, mode: 'simplex', paper: 'a4' }] },
      lineup: null,
      canEditSetup: false,
      setupEnsembleId: null,
      documents: [doc('a', 'v1'), doc('a', 'v2'), doc('b', 'v1')],
      missing: [],
    };
    expect(planScores(plan).map((s) => s.scoreId)).toEqual(['a', 'b']);
  });
});

describe('statusChanges', () => {
  const job = (id: string, status: PrintJob['status']): PrintJob => ({
    id,
    status,
    source: { kind: 'folder', title: 'Marschbuch', voices: [] },
    printer: { id: 'p', name: 'Drucker' },
    pages: 4,
    printedPages: null,
    error: null,
    createdAt: '2026-11-18T10:00:00Z',
    updatedAt: '2026-11-18T10:00:00Z',
  });

  it('reports changed jobs only, not new ones', () => {
    const changes = statusChanges([job('1', 'waiting'), job('2', 'printing')], [job('1', 'printing'), job('2', 'printing'), job('3', 'waiting')]);
    expect(changes.map((c) => [c.job.id, c.status])).toEqual([['1', 'printing']]);
  });
});
