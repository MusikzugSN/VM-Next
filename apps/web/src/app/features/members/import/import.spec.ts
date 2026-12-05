import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { ImportMappingResponse, ImportPreviewResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ImportFieldsDialog, draftsOf, errorsByColumn } from './import-fields-dialog';
import { ImportMapping, valueGroupsOf } from './import-mapping';
import { ImportPreview } from './import-preview';

registerLocaleData(localeDe);

const RUN = '01900000-0000-7000-8000-000000001301';
const ENSEMBLE = '01900000-0000-7000-8000-000000001302';
const ROW = '01900000-0000-7000-8000-000000001303';
const FIELD = '01900000-0000-7000-8000-000000001304';
const OPTION = '01900000-0000-7000-8000-000000001305';

const mapping: ImportMappingResponse = {
  runId: RUN,
  mode: 'create',
  fileName: 'mitglieder.csv',
  rowCount: 2,
  columns: [
    { index: 0, header: 'Vorname', target: 'firstName', samples: ['Anna'], distinct: ['Anna', 'Bert'], suggestedType: 'text' },
    { index: 1, header: 'Nachname', target: 'lastName', samples: ['Neu'], distinct: ['Neu'], suggestedType: 'text' },
    { index: 2, header: 'Gruppe', target: null, samples: ['HO'], distinct: ['HO', 'JO'], suggestedType: 'select' },
    { index: 3, header: 'Größe', target: null, samples: ['M'], distinct: ['M', 'L'], suggestedType: 'select' },
  ],
  targets: [
    { key: 'firstName', kind: 'text', required: true, label: null, fieldType: null },
    { key: 'lastName', kind: 'text', required: true, label: null, fieldType: null },
    { key: 'ensembles', kind: 'value', required: false, label: null, fieldType: null },
    { key: `field:${FIELD}`, kind: 'custom', required: false, label: 'Jackengröße', fieldType: 'select' },
  ],
  values: { gender: [], status: [], model: [], ensembles: [{ value: ENSEMBLE, label: 'Hauptorchester' }], consent: [], fields: { [`field:${FIELD}`]: [{ value: OPTION, label: 'M' }] } },
  canCreateFields: true,
  valueMapping: {},
};

const preview = (state: ImportPreviewResponse['rows'][number]['state']): ImportPreviewResponse => ({
  runId: RUN,
  mode: 'create',
  state: 'validated',
  counts: { ok: state === 'ok' ? 1 : 0, error: state === 'error' ? 1 : 0, duplicate: 0, unmatched: 0, unchanged: 0, skipped: 0, families: 0 },
  families: [],
  familyModel: null,
  rows: [{ id: ROW, rowNumber: 2, state, name: 'Kim Kind', values: { firstName: 'Kim', lastName: 'Kind' }, errors: state === 'error' ? [{ field: 'guardianLastName', code: 'guardian_required' }] : [], duplicateOf: null, matched: null, changes: [], familyKey: null }],
});

async function setup(post: (url: string) => unknown = vi.fn((url: string) => of(url.includes('commit') ? { created: 1, updated: 0, skipped: 0, memberIds: [], rollbackUntil: '2026-12-09T10:00:00.000Z' } : preview('ok')))) {
  await TestBed.configureTestingModule({
    imports: [TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    providers: [provideRouter([]), { provide: ApiClient, useValue: { post } }, { provide: LOCALE_ID, useValue: 'de-DE' }],
  }).compileComponents();
  return post;
}

const button = (el: HTMLElement, text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text)) as HTMLButtonElement;

describe('Import (V-52, V-53)', () => {
  it('maps a column to ensembles and asks for its values', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportMapping);
    fixture.componentRef.setInput('mapping', mapping);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const select = el.querySelectorAll('select')[2] as HTMLSelectElement;
    select.value = 'ensembles';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(el.textContent).toContain('Werte für Ensembles');
    const valueSelect = el.querySelectorAll('select')[4] as HTMLSelectElement;
    valueSelect.value = ENSEMBLE;
    valueSelect.dispatchEvent(new Event('change'));
    button(el, 'Prüfen').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining(`/member-import/${RUN}/set-mapping`),
      {
        columns: [
          { index: 0, target: 'firstName' },
          { index: 1, target: 'lastName' },
          { index: 2, target: 'ensembles' },
          { index: 3, target: null },
        ],
        valueMapping: { ensembles: { HO: ENSEMBLE, JO: null } },
        saveMapping: true,
      },
      expect.anything(),
    );
  });

  it('blocks the commit while errors are open and lets rows be skipped', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', preview('error'));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Erziehungsberechtigte Person: Nachname: unter 18 Pflicht');
    const commit = button(el, '0 Mitglieder anlegen');
    expect(commit.disabled || commit.getAttribute('aria-disabled') === 'true').toBe(true);
    button(el, 'Überspringen').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining(`/member-import/${RUN}/resolve-row`), { action: 'skip', rowId: ROW }, expect.anything());
  });

  it('commits a clean preview', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', preview('ok'));
    const committed = vi.fn();
    fixture.componentInstance.committed.subscribe(committed);
    await fixture.whenStable();
    button(fixture.nativeElement as HTMLElement, '1 Mitglieder anlegen').click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(committed).toHaveBeenCalledWith(expect.objectContaining({ created: 1 })));
    expect(post).toHaveBeenCalledWith(expect.stringContaining(`/member-import/${RUN}/commit`), {}, expect.anything());
  });

  it('groups values of custom select fields under the field target (V-52)', () => {
    const groups = valueGroupsOf(mapping, { 0: 'firstName', 2: 'ensembles', 3: `field:${FIELD}` });
    expect(groups.map((g) => [g.key, g.kind, g.name, g.values])).toEqual([
      ['ensembles', 'ensembles', '', ['HO', 'JO']],
      [`field:${FIELD}`, 'custom', 'Jackengröße', ['M', 'L']],
    ]);
  });

  it('offers to create fields for unmapped columns only with the right (V-2, V-52)', async () => {
    await setup();
    const fixture = TestBed.createComponent(ImportMapping);
    fixture.componentRef.setInput('mapping', mapping);
    await fixture.whenStable();
    expect(button(fixture.nativeElement as HTMLElement, 'Felder für 2 Spalten anlegen')).toBeTruthy();
    fixture.componentRef.setInput('mapping', { ...mapping, canCreateFields: false });
    await fixture.whenStable();
    expect(button(fixture.nativeElement as HTMLElement, 'Felder für')).toBeUndefined();
  });

  it('creates fields for the selected columns and reports errors per column (V-2, V-52)', async () => {
    const drafts = draftsOf(mapping.columns.slice(2));
    expect(drafts.map((d) => [d.index, d.name, d.type, d.selected])).toEqual([
      [2, 'Gruppe', 'select', true],
      [3, 'Größe', 'select', true],
    ]);
    expect(errorsByColumn(drafts, [{ path: '/body/fields/1/name', code: 'name_taken' }])).toEqual({ 3: { name: 'name_taken' } });

    const post = await setup(vi.fn(() => of({ mapping, created: [{ index: 3, target: `field:${FIELD}`, valueMapping: { M: OPTION, L: null } }] })));
    const fixture = TestBed.createComponent(ImportFieldsDialog);
    fixture.componentRef.setInput('runId', RUN);
    fixture.componentRef.setInput('columns', mapping.columns.slice(3));
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    fixture.componentInstance.open.set(true);
    await fixture.whenStable();
    const purpose = document.body.querySelector('textarea') as HTMLTextAreaElement;
    purpose.value = 'Bestellung der Vereinsjacken';
    purpose.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    [...document.body.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].find((b) => b.textContent?.includes('Felder anlegen'))?.click();
    await vi.waitFor(() => expect(created).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining(`/member-import/${RUN}/create-fields`),
      { fields: [{ index: 3, name: 'Größe', type: 'select', purpose: 'Bestellung der Vereinsjacken' }] },
      expect.anything(),
    );
  });
});
