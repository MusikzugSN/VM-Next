import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { NO_IMPORT_DEFAULTS, type ImportMappingResponse, type ImportPreviewResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ImportMapping, valueGroupsOf } from './import-mapping';
import { errorsByColumn, newFieldDraft, newFieldProblems } from './import-new-fields';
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
  state: 'uploaded',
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
  defaultStatus: { key: 'active', name: 'Aktiv' },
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
  guardians: [],
  gaps: { membership: 0, ensemble: 0, entryDate: 0, status: 0 },
  defaults: NO_IMPORT_DEFAULTS,
  defaultOptions: { models: [{ value: 'active', label: 'Aktive' }], ensembles: [], statuses: [] },
  defaultStatus: { key: 'active', name: 'Aktiv' },
  rows: [{ id: ROW, rowNumber: 2, state, name: 'Kim Kind', values: { firstName: 'Kim', lastName: 'Kind' }, errors: state === 'error' ? [{ field: 'guardianLastName', code: 'guardian_required' }] : [], warnings: [], duplicateOf: null, matched: null, changes: [], familyKey: null }],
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
    expect(el.textContent).toContain('Erziehungsberechtigte Person: Nachname: Unter 18 Jahren ist diese Angabe Pflicht.');
    const commit = button(el, '0 Mitglieder anlegen');
    expect(commit.disabled || commit.getAttribute('aria-disabled') === 'true').toBe(true);
    button(el, 'Überspringen').click();
    await fixture.whenStable();
    expect(post).toHaveBeenCalledWith(expect.stringContaining(`/member-import/${RUN}/resolve-row`), { action: 'skip', rowId: ROW }, expect.anything());
  });

  it('corrects a row field by field and stays open while errors remain (V-53)', async () => {
    const broken = preview('error');
    broken.rows[0].values = { street: 'Weg 1', birthDate: '31.02.2010', lastName: 'Kind', firstName: 'Kim' };
    broken.rows[0].errors = [{ field: 'birthDate', code: 'invalid_date' }, { field: 'person', code: 'duplicate_in_file', otherRow: 4 }];
    let answer = broken;
    const post = await setup(vi.fn(() => of(answer)));
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', broken);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Diese Person steht schon in Zeile 4.');
    button(fixture.nativeElement as HTMLElement, 'Korrigieren').click();
    await fixture.whenStable();
    const dialog = () => document.querySelector('[role="dialog"]') as HTMLElement;
    expect([...dialog().querySelectorAll('[vm-field-label]')].map((l) => l.textContent?.trim())).toEqual(['Vorname', 'Nachname', 'Geburtsdatum', 'Straße']);
    const date = dialog().querySelector('[aria-invalid="true"]') as HTMLInputElement;
    expect(date.value).toBe('31.02.2010');
    expect(document.getElementById(date.getAttribute('aria-describedby')?.split(' ')[0] ?? '')?.textContent).toContain('TT.MM.JJJJ');
    const submit = () => dialog().querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    submit();
    await fixture.whenStable();
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(dialog()).not.toBeNull();
    answer = preview('ok');
    submit();
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(dialog()).toBeNull());
  });

  it('names missing data and sets a default for all rows (V-53)', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', { ...preview('ok'), gaps: { membership: 20, ensemble: 0, entryDate: 0, status: 1 } });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('20 Personen bekommen keine Mitgliedschaft.');
    expect(el.textContent).toContain('1 Person bekommt den Status „Aktiv“.');
    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'active';
    select.dispatchEvent(new Event('change'));
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/set-defaults'), { ...NO_IMPORT_DEFAULTS, modelKey: 'active' }, expect.anything());
  });

  it('waits for the whole year before it saves the default entry date (V-53)', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', { ...preview('ok'), gaps: { membership: 0, ensemble: 0, entryDate: 3, status: 0 } });
    await fixture.whenStable();
    const date = (fixture.nativeElement as HTMLElement).querySelector('input[type="date"]') as HTMLInputElement;
    const enter = (value: string) => {
      date.value = value;
      date.dispatchEvent(new Event('change'));
    };
    enter('0002-01-01');
    enter('0201-01-01');
    expect(post).not.toHaveBeenCalled();
    enter('2010-01-01');
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/set-defaults'), { ...NO_IMPORT_DEFAULTS, entryDate: '2010-01-01' }, expect.anything());
  });

  it('forgets what was typed when the correction is cancelled (V-53)', async () => {
    await setup();
    const broken = preview('error');
    broken.rows[0].values = { firstName: 'Kim', lastName: 'Kind' };
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', broken);
    await fixture.whenStable();
    const lastName = () => document.querySelectorAll<HTMLInputElement>('[role="dialog"] input')[1];
    const open = async () => {
      button(fixture.nativeElement as HTMLElement, 'Korrigieren').click();
      await vi.waitFor(() => expect(lastName()).toBeDefined());
    };
    await open();
    lastName().value = 'Test';
    lastName().dispatchEvent(new Event('input'));
    await fixture.whenStable();
    button(document.querySelector('[role="dialog"]') as HTMLElement, 'Abbrechen').click();
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    await open();
    expect(lastName().value).toBe('Kind');
  });

  it('separates families from people at the same address and offers guardians (V-3, V-9)', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', {
      ...preview('ok'),
      familyModel: { key: 'family', name: 'Familie' },
      families: [
        { key: 'a', kind: 'family', address: 'Weg 1', names: ['A Fam', 'B Fam'], accepted: false },
        { key: 'b', kind: 'same-address', address: 'Weg 2', names: ['C Eins', 'D Zwei'], accepted: false },
      ],
      guardians: [{ childRowId: ROW, childName: 'Kim Kind', candidates: [{ rowId: FIELD, name: 'Petra Kind', accepted: false }] }],
    });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect([...el.querySelectorAll('h2')].map((h) => h.textContent?.trim())).toEqual(['Prüfen', 'Familien', 'Gleiche Anschrift', 'Erziehungsberechtigte']);
    const check = el.querySelector('input[type=checkbox]') as HTMLInputElement;
    check.click();
    expect(post).toHaveBeenCalledWith(expect.stringContaining('/accept-guardian'), { childRowId: ROW, guardianRowId: FIELD, accept: true }, expect.anything());
  });

  it('commits a clean preview', async () => {
    const post = await setup();
    const fixture = TestBed.createComponent(ImportPreview);
    fixture.componentRef.setInput('preview', preview('ok'));
    const committed = vi.fn();
    fixture.componentInstance.committed.subscribe(committed);
    await fixture.whenStable();
    button(fixture.nativeElement as HTMLElement, '1 Mitglied anlegen').click();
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

  it('offers a new custom field in the field choice only with the right (V-2, V-52)', async () => {
    await setup();
    const fixture = TestBed.createComponent(ImportMapping);
    fixture.componentRef.setInput('mapping', mapping);
    await fixture.whenStable();
    const options = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('select')[3].options].map((o) => o.textContent?.trim());
    expect(options()).toContain('Neues eigenes Feld …');
    fixture.componentRef.setInput('mapping', { ...mapping, canCreateFields: false });
    await fixture.whenStable();
    expect(options()).not.toContain('Neues eigenes Feld …');
  });

  it('checks new fields before sending and names errors per column (V-2, V-52)', () => {
    const drafts = { 2: newFieldDraft(mapping.columns[2], ''), 3: { ...newFieldDraft(mapping.columns[3], 'Bestellung der Vereinsjacken'), name: 'gruppe' } };
    expect(drafts[2]).toEqual({ name: 'Gruppe', type: 'select', purpose: '' });
    expect(newFieldProblems([2, 3], drafts)).toEqual({ 2: { purpose: 'required' }, 3: { name: 'name_taken' } });
    const short = { ...drafts, 2: { ...drafts[2], purpose: '  123456789 ' } };
    expect(newFieldProblems([2], short)).toEqual({ 2: { purpose: 'purpose_too_short' } });
    expect(newFieldProblems([2], { 2: { ...drafts[2], purpose: '1234567890' } })).toEqual({});
    expect(errorsByColumn([2, 3], short, [{ path: '/body/fields/0/purpose', code: 'too_small' }])).toEqual({ 2: { purpose: 'purpose_too_short' } });
    expect(errorsByColumn([2, 3], drafts, [{ path: '/body/fields/1/name', code: 'name_taken' }])).toEqual({ 3: { name: 'name_taken' } });
  });

  it('creates a new field when checking and maps the column and its values to it (V-2, V-52)', async () => {
    const post = await setup(
      vi.fn((url: string) => of(url.includes('create-fields') ? { mapping, created: [{ index: 3, target: `field:${FIELD}`, valueMapping: { M: OPTION, L: null } }] } : preview('ok'))),
    );
    const fixture = TestBed.createComponent(ImportMapping);
    fixture.componentRef.setInput('mapping', mapping);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const select = el.querySelectorAll('select')[3] as HTMLSelectElement;
    select.value = 'new';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const purpose = el.querySelector('input[aria-label="Zweck des neuen Felds für Spalte Größe"]') as HTMLInputElement;
    purpose.value = 'Bestellung der Vereinsjacken';
    purpose.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    button(el, 'Prüfen').click();
    await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(`/member-import/${RUN}/create-fields`),
      { fields: [{ index: 3, name: 'Größe', type: 'select', purpose: 'Bestellung der Vereinsjacken' }] },
      expect.anything(),
    );
    expect(post).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(`/member-import/${RUN}/set-mapping`),
      expect.objectContaining({
        columns: [
          { index: 0, target: 'firstName' },
          { index: 1, target: 'lastName' },
          { index: 2, target: null },
          { index: 3, target: `field:${FIELD}` },
        ],
        valueMapping: { [`field:${FIELD}`]: { M: OPTION, L: null } },
      }),
      expect.anything(),
    );
  });
});
