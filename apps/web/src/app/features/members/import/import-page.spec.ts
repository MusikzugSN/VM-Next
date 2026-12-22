import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ImportResultResponse, ImportRollback } from '@vm-web/shared';
import { of, throwError } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import { SessionStore } from '../../../core/auth/session.store';
import { ImportPage } from './import-page';

registerLocaleData(localeDe);

const RUN = '01900000-0000-7000-8000-000000001401';
const until = '2026-12-30T10:00:00.000Z';
const possible: ImportRollback = { state: 'possible', blockedCount: 0, until };

const result = (patch: Partial<ImportResultResponse> = {}): ImportResultResponse => ({
  runId: RUN,
  mode: 'create',
  state: 'committed',
  fileName: 'mitglieder.csv',
  counts: { created: 2, updated: 0, skipped: 1 },
  committedAt: until,
  rollback: possible,
  batch: null,
  ...patch,
});

async function open(state: string, options: { result?: ImportResultResponse; rollback?: ImportRollback; post?: () => unknown } = {}) {
  const gets: string[] = [];
  const get = (url: string) => {
    gets.push(url);
    if (url.endsWith('/history'))
      return of({ items: [{ id: RUN, mode: 'create', fileName: 'mitglieder.csv', state, createdAt: until, createdBy: 'Oskar', committedAt: until, counts: { created: 2, updated: 0 }, rollback: options.rollback ?? possible }] });
    if (url.endsWith('/result')) return of(options.result ?? result());
    if (url.endsWith('/rollback-blockers')) return of({ items: [{ memberId: RUN, name: 'Anna Neu', memberNumber: '0002', reason: 'edited' }], hiddenCount: 1 });
    return of({ runId: RUN, mode: 'create', state, fileName: 'mitglieder.csv', rowCount: 0, columns: [], targets: [], values: { gender: [], status: [], model: [], ensembles: [], consent: [], fields: {} }, defaultStatus: null, canCreateFields: false, valueMapping: {} });
  };
  const postVoid = vi.fn(options.post ?? (() => of(undefined)));
  await TestBed.configureTestingModule({
    imports: [ImportPage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    providers: [provideRouter([]), { provide: ApiClient, useValue: { get, postVoid } }, { provide: SessionStore, useValue: { can: () => true } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  const fixture = TestBed.createComponent(ImportPage);
  fixture.componentRef.setInput('run', RUN);
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect(step(fixture.nativeElement as HTMLElement)).not.toContain('1.');
  });
  return { el: fixture.nativeElement as HTMLElement, gets, postVoid, fixture };
}

const step = (el: HTMLElement) => el.querySelector('[aria-current="step"]')?.textContent?.trim();

describe('ImportPage (V-54, V-55)', () => {
  it('opens an uploaded run at the mapping without asking for the preview', async () => {
    const { el, gets } = await open('uploaded');
    expect(step(el)).toContain('2.');
    expect(gets.some((url) => url.endsWith('/preview'))).toBe(false);
  });

  it('opens a finished run at its result and offers the existing PDF', async () => {
    const { el } = await open('committed', { result: result({ batch: { id: RUN, createdAt: until, pdfAvailable: true } }) });
    expect(step(el)).toContain('4.');
    expect(el.textContent).toContain('angelegt 2');
    expect(el.querySelector<HTMLAnchorElement>('a[download]')?.href).toContain(RUN);
  });

  it('says that a deleted PDF gets new codes', async () => {
    const { el } = await open('committed', { result: result({ batch: { id: RUN, createdAt: until, pdfAvailable: false } }) });
    expect(el.querySelector('a[download]')).toBeNull();
    expect(el.textContent).toContain('enthält neue Codes');
  });

  it('shows a rolled back run as such', async () => {
    const { el } = await open('rolled-back', { result: result({ state: 'rolled-back', rollback: { state: 'none', blockedCount: 0, until } }), rollback: { state: 'none', blockedCount: 0, until } });
    expect(el.textContent).toContain('Import zurückgenommen');
    expect(el.textContent).not.toContain('Import rückgängig machen');
  });

  it('explains why a rollback is not possible and lists the members', async () => {
    const { el, fixture } = await open('committed', { rollback: { state: 'edited', blockedCount: 2, until } });
    expect(el.textContent).not.toContain('Import rückgängig machen');
    expect(el.textContent).toContain('weil 2 Mitglieder geändert wurden');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Geänderte Mitglieder anzeigen'))?.click();
    await fixture.whenStable();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Anna Neu (0002)');
    expect(dialog?.textContent).toContain('1 weiteres Mitglied');
  });

  it('opens the same list when the rollback is refused', async () => {
    const problem = new ApiProblem(409, 'import-rollback-blocked');
    const { el, fixture, postVoid } = await open('committed', { post: () => throwError(() => problem) });
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Import rückgängig machen'))?.click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"], [role="dialog"]')).not.toBeNull());
    [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button, [role="dialog"] button')].find((b) => b.textContent?.includes('Import rückgängig machen'))?.click();
    await vi.waitFor(() => expect(postVoid).toHaveBeenCalled());
    await vi.waitFor(() => expect(document.body.textContent).toContain('Anna Neu (0002)'));
  });
});
