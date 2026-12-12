import type { FieldDef } from '../common/custom-fields';
import { optionLabels, parseCustomValue, parseImportNumber, suggestFieldType } from './import-custom-fields';
import { evaluateRows, type ImportContext, type StoredRow } from './import-rows';

const SIZE = '01900000-0000-7000-8000-000000001301';
const SIZE_M = '01900000-0000-7000-8000-000000001302';
const SIZE_L = '01900000-0000-7000-8000-000000001303';
const SINCE = '01900000-0000-7000-8000-000000001304';
const HOURS = '01900000-0000-7000-8000-000000001305';
const DRIVER = '01900000-0000-7000-8000-000000001306';
const TAGS = '01900000-0000-7000-8000-000000001307';

const select: FieldDef = { id: SIZE, name: 'Größe', type: 'select', required: true, options: [{ id: SIZE_M, label: 'M' }, { id: SIZE_L, label: 'L' }] };
const multi: FieldDef = { id: TAGS, name: 'Gruppen', type: 'multiselect', required: false, options: [{ id: SIZE_M, label: 'M' }, { id: SIZE_L, label: 'L' }] };
const date: FieldDef = { id: SINCE, name: 'Seit', type: 'date', required: false, options: [] };
const number: FieldDef = { id: HOURS, name: 'Stunden', type: 'number', required: false, options: [] };
const flag: FieldDef = { id: DRIVER, name: 'Führerschein', type: 'boolean', required: false, options: [] };
const mapping = { columns: {}, valueMapping: { [`field:${SIZE}`]: { M: SIZE_M, l: SIZE_L, '?': null }, [`field:${TAGS}`]: { M: SIZE_M, L: SIZE_L } } };

describe('custom fields in the member import (V-52)', () => {
  it('converts cells by field type', () => {
    expect(parseCustomValue(select, 'l', mapping)).toEqual({ value: SIZE_L });
    expect(parseCustomValue(select, '?', mapping)).toEqual({ value: null });
    expect(parseCustomValue(select, 'XL', mapping)).toEqual({ code: 'unknown_value' });
    expect(parseCustomValue(multi, 'M, L / M', mapping)).toEqual({ value: [SIZE_M, SIZE_L] });
    expect(parseCustomValue(date, '01.02.2003', mapping)).toEqual({ value: '2003-02-01' });
    expect(parseCustomValue(date, '31.02.2003', mapping)).toEqual({ code: 'invalid_date' });
    expect(parseCustomValue(number, '1.234,5', mapping)).toEqual({ value: 1234.5 });
    expect(parseCustomValue(number, 'zwei', mapping)).toEqual({ code: 'invalid_number' });
    expect(parseCustomValue(flag, 'X', mapping)).toEqual({ value: true });
    expect(parseCustomValue(flag, 'nein', mapping)).toEqual({ value: false });
    expect(parseCustomValue(flag, '', mapping)).toEqual({ value: null });
  });

  it('reads German and plain numbers', () => {
    expect(parseImportNumber('12')).toBe(12);
    expect(parseImportNumber('1,5')).toBe(1.5);
    expect(parseImportNumber('1.5')).toBe(1.5);
    expect(parseImportNumber('1.000')).toBe(1000);
    expect(parseImportNumber('-3')).toBe(-3);
    expect(parseImportNumber('1,2,3')).toBeNull();
  });

  it('suggests a field type from the column values', () => {
    expect(suggestFieldType(['ja', 'nein', 'X'])).toBe('boolean');
    expect(suggestFieldType(['01.02.2003', '2004-05-06'])).toBe('date');
    expect(suggestFieldType(['12', '3,5'])).toBe('number');
    expect(suggestFieldType(['https://example.org'])).toBe('link');
    expect(suggestFieldType(['M', 'L', 'M', 'm'])).toBe('select');
    expect(suggestFieldType(['Allergie gegen Nüsse', 'keine'])).toBe('text');
    expect(suggestFieldType([])).toBe('text');
  });

  it('builds options from the distinct values', () => {
    expect(optionLabels('select', ['M', 'm', 'L'])).toEqual(['M', 'L']);
    expect(optionLabels('multiselect', ['M, L', 'S'])).toEqual(['M', 'L', 'S']);
    expect(optionLabels('text', ['M'])).toEqual([]);
  });

  it('reports field errors per row and compares values when updating', () => {
    const context: ImportContext = {
      mode: 'update',
      mapping: { columns: { 0: 'memberNumber', 1: `field:${SIZE}`, 2: `field:${HOURS}` }, valueMapping: mapping.valueMapping },
      today: '2026-12-05',
      statusKeys: [],
      defaultStatusKey: 'active',
      modelKeys: [],
      familyModelKey: null,
      ensembleIds: [],
      consentTypeIds: [],
      existing: [{ id: 'm1', memberNumber: '0001', firstName: 'Anna', lastName: 'Alt', birthDate: null, gender: null, email: null, phone: null, mobile: null, street: null, postalCode: null, city: null, entryDate: null }],
      acceptedFamilies: {},
      customFields: [select, number],
      existingCustomValues: new Map([['m1', { [SIZE]: SIZE_M, [HOURS]: 4 }]]),
    };
    const rows: StoredRow[] = [
      { id: 'r1', rowNumber: 2, raw: ['0001', 'l', '4'], edits: null, skipped: false, included: false },
      { id: 'r2', rowNumber: 3, raw: ['0001', 'XL', 'viele'], edits: null, skipped: false, included: false },
    ];
    const [ok, bad] = evaluateRows(rows, context);
    expect(ok).toMatchObject({ state: 'ok', changes: [{ field: `field:${SIZE}`, before: 'M', after: 'L' }] });
    expect(ok.data?.customFields).toEqual({ [SIZE]: SIZE_L, [HOURS]: 4 });
    expect(bad.errors).toEqual(expect.arrayContaining([{ field: `field:${SIZE}`, code: 'unknown_value' }, { field: `field:${HOURS}`, code: 'invalid_number' }]));
  });
});
