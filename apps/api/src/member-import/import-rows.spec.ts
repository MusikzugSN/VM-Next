import type { MemberField } from '@vm-web/shared';
import { evaluateRows, parseFieldValue, type ImportContext, type StoredRow } from './import-rows';

const TYPE = '01900000-0000-7000-8000-000000001201';
const ENSEMBLE = '01900000-0000-7000-8000-000000001202';

const context = (overrides: Partial<ImportContext> = {}): ImportContext => ({
  mode: 'create',
  mapping: {
    columns: { 0: 'memberNumber', 1: 'firstName', 2: 'lastName', 3: 'birthDate', 4: 'street', 5: 'postalCode', 6: 'city', 7: 'status', 8: 'ensembles', 9: `consent:${TYPE}`, 10: 'consentDate', 11: 'guardianLastName', 12: 'guardianFirstName', 13: 'email' },
    valueMapping: { status: { A: 'active', P: 'passive', X: null }, ensembles: { HO: ENSEMBLE, JO: null }, consent: { ja: 'yes', nein: 'no', '?': null } },
  },
  today: '2026-12-02',
  statusKeys: ['active', 'passive'],
  defaultStatusKey: 'active',
  modelKeys: ['active', 'family'],
  familyModelKey: 'family',
  ensembleIds: [ENSEMBLE],
  consentTypeIds: [TYPE],
  existing: [
    { id: 'm1', memberNumber: '0001', firstName: 'Anna', lastName: 'Alt', birthDate: '1980-01-01', gender: null, email: 'anna@example.org', phone: null, street: 'Weg 1', postalCode: '74388', city: 'Talheim', entryDate: '2000-01-01' },
  ],
  acceptedFamilies: {},
  ...overrides,
});

let n = 0;
const row = (values: string[], extra: Partial<StoredRow> = {}): StoredRow => ({ id: `r${++n}`, rowNumber: n + 1, raw: values, edits: null, skipped: false, included: false, ...extra });

describe('evaluateRows (V-53)', () => {
  it('normalizes a good row and maps status, ensembles and consents', () => {
    const [r] = evaluateRows([row(['', 'Bert', 'Neu', '09.05.1990', 'Bergstr. 3', '74388', 'Talheim', 'P', 'HO, JO', 'ja', '01.03.2026', '', '', 'bert@example.org'])], context());
    expect(r).toMatchObject({ state: 'ok', name: 'Bert Neu', errors: [] });
    expect(r.data).toMatchObject({ statusKey: 'passive', ensembleIds: [ENSEMBLE], consents: [{ consentTypeId: TYPE, decision: 'granted' }], consentDate: '2026-03-01', fields: { birthDate: '1990-05-09' } });
  });

  it('reports wrong dates, mail, unknown values, missing consent date and guardians of minors', () => {
    const [r] = evaluateRows([row(['', 'Kim', '', '31.02.2015', '', '', '', 'Z', 'XX', 'ja', '', '', '', 'kein-mail'])], context());
    expect(r.state).toBe('error');
    expect(r.errors.map((e) => `${e.field}:${e.code}`).sort()).toEqual(
      ['birthDate:invalid_date', 'consentDate:required', 'email:invalid_email', 'ensembles:unknown_value', 'lastName:required', 'status:unknown_value'].sort(),
    );
    const [child] = evaluateRows([row(['', 'Kim', 'Kind', '2015-01-01', '', '', '', 'A', '', '', '', '', '', ''])], context());
    expect(child.errors).toEqual([{ field: 'guardianLastName', code: 'guardian_required' }]);
  });

  it('finds duplicates by number or name and birth date, also within the file', () => {
    const rows = evaluateRows(
      [row(['0001', 'X', 'Y', '', '', '', '', '', '', '', '', '', '', '']), row(['', 'anna', 'ALT', '1980-01-01', '', '', '', '', '', '', '', '', '', '']), row(['', 'Eva', 'Ehe', '1970-01-01', '', '', '', '', '', '', '', '', '', '']), row(['', 'Eva', 'Ehe', '1970-01-01', '', '', '', '', '', '', '', '', '', ''])],
      context(),
    );
    expect(rows.map((r) => r.state)).toEqual(['duplicate', 'duplicate', 'ok', 'error']);
    expect(rows[1].duplicateOf?.id).toBe('m1');
    const [included] = evaluateRows([row(['', 'anna', 'ALT', '1980-01-01', '', '', '', '', '', '', '', '', '', ''], { included: true })], context());
    expect(included.state).toBe('ok');
  });

  it('flags a name without birth date as possible duplicate, but not a different birth date', () => {
    const existing = [
      ...context().existing,
      { id: 'm2', memberNumber: '0002', firstName: 'Ole', lastName: 'Ohne', birthDate: null, gender: null, email: null, phone: null, street: null, postalCode: null, city: null, entryDate: null },
    ];
    const names = context({ existing, mapping: { columns: { 0: 'firstName', 1: 'lastName' }, valueMapping: {} } });
    const [anna, ole, neu] = evaluateRows([row(['Anna', 'Alt']), row(['ole', 'OHNE']), row(['Neu', 'Person'])], names);
    expect([anna.state, anna.duplicateOf?.id, ole.state, ole.duplicateOf?.id, neu.state]).toEqual(['duplicate', 'm1', 'duplicate', 'm2', 'ok']);
    const [other, withDate] = evaluateRows([row(['', 'Anna', 'Alt', '1990-01-01', '', '', '', '', '', '', '', '', '', '']), row(['', 'Ole', 'Ohne', '1990-01-01', '', '', '', '', '', '', '', '', '', ''])], context({ existing }));
    expect([other.state, withDate.state, withDate.duplicateOf?.id]).toEqual(['ok', 'duplicate', 'm2']);
  });

  it('suggests families for two rows at the same address', () => {
    const rows = evaluateRows(
      [row(['', 'Paul', 'Fam', '1980-01-01', 'Bergstraße 3', '74388', 'Talheim', '', '', '', '', '', '', '']), row(['', 'Paula', 'Fam', '1982-01-01', ' bergstraße  3', '74388', 'TALHEIM', '', '', '', '', '', '', '']), row(['', 'Solo', 'X', '1982-01-01', 'Weg 9', '74388', 'Talheim', '', '', '', '', '', '', ''])],
      context(),
    );
    expect(rows.map((r) => r.familyKey)).toEqual(['bergstraße 3|74388|talheim', 'bergstraße 3|74388|talheim', null]);
  });

  it('matches existing members in update mode and lists only changed fields', () => {
    const ctx = context({ mode: 'update', mapping: { columns: { 0: 'memberNumber', 1: 'email', 2: 'city' }, valueMapping: {} } });
    const rows = [...evaluateRows([row(['0001', 'anna@neu.example.org', 'Talheim']), row(['9999', 'x@example.org', ''])], ctx), ...evaluateRows([row(['0001', 'anna@example.org', 'Talheim'])], ctx)];
    expect(rows.map((r) => r.state)).toEqual(['ok', 'unmatched', 'unchanged']);
    expect(rows[0].changes).toEqual([{ field: 'email', before: 'anna@example.org', after: 'anna@neu.example.org' }]);
  });

  it('applies edits and skips', () => {
    const [edited, skipped] = evaluateRows([row(['', 'Bert', '', '', '', '', '', '', '', '', '', '', '', ''], { edits: { lastName: 'Neu' } }), row(['', 'X', 'Y', '', '', '', '', '', '', '', '', '', '', ''], { skipped: true })], context());
    expect(edited.state).toBe('ok');
    expect(skipped.state).toBe('skipped');
  });

  it('reads custom fields of every type and reports wrong values (V-52)', () => {
    const field = (id: string, type: MemberField['type'], options: MemberField['options'] = []): MemberField => ({ id, name: id, type, required: true, purpose: 'x', position: 0, options });
    const size = field('01900000-0000-7000-8000-000000001301', 'select', [{ id: '01900000-0000-7000-8000-000000001302', label: 'M' }]);
    expect(parseFieldValue(field('a', 'number'), '1.250,5')).toBe(1250.5);
    expect(parseFieldValue(field('a', 'boolean'), 'Ja')).toBe(true);
    expect(parseFieldValue(field('a', 'boolean'), 'vielleicht')).toBeUndefined();
    expect(parseFieldValue(field('a', 'date'), '09.05.1990')).toBe('1990-05-09');
    expect(parseFieldValue(size, 'm')).toBe('01900000-0000-7000-8000-000000001302');
    expect(parseFieldValue(size, 'XL')).toBeUndefined();
    const ctx = context({ customFields: [size], mapping: { columns: { 0: 'firstName', 1: 'lastName', 2: `field:${size.id}` }, valueMapping: {} } });
    const [ok, wrong, empty] = evaluateRows([row(['A', 'B', 'M']), row(['C', 'D', 'XL']), row(['E', 'F', ''])], ctx);
    expect(ok.data?.customFields).toEqual({ [size.id]: '01900000-0000-7000-8000-000000001302' });
    expect(wrong.errors).toEqual([{ field: `field:${size.id}`, code: 'unknown_value' }]);
    expect([empty.state, empty.data?.customFields]).toEqual(['ok', {}]);
  });

  it('stops numbers that are taken elsewhere or twice in the file (V-53)', () => {
    const rows = evaluateRows(
      [row(['0099', 'A', 'B', '', '', '', '', '', '', '', '', '', '', '']), row(['0100', 'C', 'D', '', '', '', '', '', '', '', '', '', '', '']), row(['0100', 'E', 'F', '', '', '', '', '', '', '', '', '', '', ''])],
      context({ takenNumbers: new Set(['0001', '0099']) }),
    );
    expect(rows.map((r) => r.errors)).toEqual([[{ field: 'memberNumber', code: 'number_taken' }], [], [{ field: 'memberNumber', code: 'duplicate_in_file' }]]);
  });

  it('allows one row per member when adding data (V-53)', () => {
    const ctx = context({ mode: 'update', mapping: { columns: { 0: 'memberNumber', 1: 'city' }, valueMapping: {} } });
    const [first, second] = evaluateRows([row(['0001', 'Heilbronn']), row(['0001', 'Talheim'])], ctx);
    expect([first.state, second.state, second.errors]).toEqual(['ok', 'error', [{ field: 'memberNumber', code: 'duplicate_in_file' }]]);
  });
});
