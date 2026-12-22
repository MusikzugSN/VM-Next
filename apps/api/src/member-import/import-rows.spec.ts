import { countGaps, evaluateRows, type ImportContext, type StoredRow } from './import-rows';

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
    { id: 'm1', memberNumber: '0001', firstName: 'Anna', lastName: 'Alt', birthDate: '1980-01-01', gender: null, email: 'anna@example.org', phone: null, mobile: null, street: 'Weg 1', postalCode: '74388', city: 'Talheim', entryDate: '2000-01-01' },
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

  it('reports wrong dates, mail, unknown values and missing consent date, and only warns about missing required info', () => {
    const [r] = evaluateRows([row(['', 'Kim', '', '31.02.2015', '', '', '', 'Z', 'XX', 'ja', '', '', '', 'kein-mail'])], context());
    expect(r.state).toBe('error');
    expect(r.errors.map((e) => `${e.field}:${e.code}`).sort()).toEqual(
      ['birthDate:invalid_date', 'consentDate:required', 'email:invalid_email', 'ensembles:unknown_value', 'lastName:required', 'status:unknown_value'].sort(),
    );
    const [child] = evaluateRows([row(['', 'Kim', 'Kind', '2015-01-01', '', '', '', 'A', '', '', '', '', '', ''])], context());
    expect(child).toMatchObject({ state: 'ok', errors: [] });
    expect(child.warnings.map((w) => `${w.field}:${w.code}`)).toEqual(['guardianLastName:guardian_missing', 'entryDate:entry_date_today', 'street:missing', 'postalCode:missing', 'city:missing']);
    expect(child.data?.guardian).toBeNull();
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
      { id: 'm2', memberNumber: '0002', firstName: 'Ole', lastName: 'Ohne', birthDate: null, gender: null, email: null, phone: null, mobile: null, street: null, postalCode: null, city: null, entryDate: null },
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

  it('stops numbers that are taken elsewhere or twice in the file (V-53)', () => {
    const rows = evaluateRows(
      [row(['0099', 'A', 'B', '', '', '', '', '', '', '', '', '', '', '']), row(['0100', 'C', 'D', '', '', '', '', '', '', '', '', '', '', '']), row(['0100', 'E', 'F', '', '', '', '', '', '', '', '', '', '', ''])],
      context({ takenNumbers: new Set(['0001', '0099']) }),
    );
    expect(rows.map((r) => r.errors)).toEqual([[{ field: 'memberNumber', code: 'number_taken' }], [], [{ field: 'memberNumber', code: 'duplicate_in_file', otherRow: rows[1].rowNumber }]]);
  });

  it('allows one row per member when adding data (V-53)', () => {
    const ctx = context({ mode: 'update', mapping: { columns: { 0: 'memberNumber', 1: 'city' }, valueMapping: {} } });
    const [first, second] = evaluateRows([row(['0001', 'Heilbronn']), row(['0001', 'Talheim'])], ctx);
    expect([first.state, second.state, second.errors]).toEqual(['ok', 'error', [{ field: 'person', code: 'duplicate_in_file', otherRow: first.rowNumber }]]);
  });

  const person = (first: string, last: string, extra: Record<number, string> = {}) => row(Array.from({ length: 14 }, (_, i) => extra[i] ?? (i === 1 ? first : i === 2 ? last : '')));
  const home = { 4: 'Weg 5', 5: '74388', 6: 'Talheim' };

  it('names the first row of a person that is listed again (V-53)', () => {
    const rows = evaluateRows([person('Eva', 'Ehe'), person('Eva', 'Ehe'), person('Eva', 'Ehe'), person('Ole', 'Ehe')], context());
    expect(rows.map((r) => r.errors)).toEqual([[], [{ field: 'person', code: 'duplicate_in_file', otherRow: rows[0].rowNumber }], [{ field: 'person', code: 'duplicate_in_file', otherRow: rows[0].rowNumber }], []]);
  });

  it('reports one message per field with a wrong date (V-53)', () => {
    const [wrong, empty] = evaluateRows([person('A', 'B', { 3: '31.02.2010' }), person('C', 'D')], context());
    const about = (r: typeof wrong) => [...r.errors, ...r.warnings].filter((e) => e.field === 'birthDate').map((e) => e.code);
    expect([about(wrong), about(empty)]).toEqual([['invalid_date'], ['missing']]);
  });

  it('fills gaps from the defaults of the run but keeps values of the row (V-53)', () => {
    const rows = [person('A', 'B'), person('C', 'D', { 7: 'P', 8: 'HO' }), person('E', 'F', { 7: 'X' })];
    const open = evaluateRows(rows, context());
    expect(countGaps(open, context())).toEqual({ membership: 3, ensemble: 2, entryDate: 3, status: 2 });
    expect(open[2].warnings).toContainEqual({ field: 'status', code: 'status_default' });
    const filled = context({ defaults: { modelKey: 'active', ensembleIds: [ENSEMBLE], statusKey: 'passive', entryDate: '2020-05-01' }, statusKeys: ['active', 'passive'] });
    const result = evaluateRows(rows, filled);
    expect(countGaps(result, filled)).toEqual({ membership: 0, ensemble: 0, entryDate: 0, status: 0 });
    expect(result.map((r) => r.data)).toEqual([
      expect.objectContaining({ modelKey: 'active', statusKey: 'passive', statusFrom: '2020-05-01', ensembleIds: [ENSEMBLE] }),
      expect.objectContaining({ statusKey: 'passive', ensembleIds: [ENSEMBLE] }),
      expect.objectContaining({ statusKey: 'passive' }),
    ]);
    expect(evaluateRows([person('G', 'H', { 7: 'A' })], filled)[0].data?.statusKey).toBe('active');
  });

  it('keeps a value that is mapped to "do not import" free of defaults (V-53)', () => {
    const { mapping } = context();
    const own = context({
      defaults: { modelKey: 'active', ensembleIds: [ENSEMBLE], statusKey: null, entryDate: null },
      mapping: { columns: { ...mapping.columns, 9: 'model' }, valueMapping: { ...mapping.valueMapping, model: { keine: null } } },
    });
    const [none, empty] = evaluateRows([person('A', 'B', { 8: 'JO', 9: 'keine' }), person('C', 'D')], own);
    expect(none.data).toMatchObject({ modelKey: null, ensembleIds: [] });
    expect(none.gaps).not.toEqual(expect.arrayContaining(['membership']));
    expect(none.gaps).not.toEqual(expect.arrayContaining(['ensemble']));
    expect(empty.data).toMatchObject({ modelKey: 'active', ensembleIds: [ENSEMBLE] });
  });

  it('tells families from people at the same address (V-9)', () => {
    const kinds = (names: [string, string][]) => evaluateRows(names.map(([first, last]) => person(first, last, home)), context()).map((r) => [r.familyKind, r.familyKey]);
    expect(kinds([['A', 'Müller-Lang'], ['B', 'müller']])).toEqual([['family', 'weg 5|74388|talheim'], ['family', 'weg 5|74388|talheim']]);
    expect(kinds([['A', 'Eins'], ['B', 'Zwei']]).map(([kind]) => kind)).toEqual(['same-address', 'same-address']);
    expect(kinds([['A', 'Eins'], ['B', 'Eins'], ['C', 'Zwei'], ['D', 'Zwei'], ['E', 'Drei']])).toEqual([
      ['family', 'weg 5|74388|talheim|eins'],
      ['family', 'weg 5|74388|talheim|eins'],
      ['family', 'weg 5|74388|talheim|zwei'],
      ['family', 'weg 5|74388|talheim|zwei'],
      [null, null],
    ]);
  });

  it('ignores name particles when it looks for families and guardians (V-3)', () => {
    const rows = [person('Mia', 'von Berg', { ...home, 3: '15.05.2015' }), person('Karl', 'von Stein', { ...home, 3: '01.01.1980' })];
    const [child, adult] = evaluateRows(rows, context());
    expect([child.familyKind, adult.familyKind]).toEqual(['same-address', 'same-address']);
    expect(child.guardianCandidates).toEqual([]);
  });

  it('leaves the gap when the default entry date is before the birth (V-53)', () => {
    const defaults = { modelKey: null, ensembleIds: [], statusKey: null, entryDate: '2010-01-01' };
    const [row] = evaluateRows([person('Mia', 'Berg', { ...home, 3: '15.05.2015' })], context({ defaults }));
    expect(row.state).toBe('ok');
    expect(row.gaps).toContain('entryDate');
    expect(row.data?.fields.entryDate).toBeNull();
  });

  it('suggests adults of the household as guardians, also without a family model (V-3)', () => {
    const rows = [person('Kim', 'Fam', { ...home, 3: '2015-01-01' }), person('Pia', 'Fam', { ...home, 3: '1985-01-01' }), person('Uwe', 'Fremd', { ...home, 3: '1985-01-01' })];
    const [child] = evaluateRows(rows, context({ familyModelKey: null }));
    expect([child.familyKey, child.guardianCandidates, child.guardianRowIds]).toEqual([null, [rows[1].id], []]);
    expect(child.warnings.map((w) => w.code)).toContain('guardian_missing');
    const [accepted] = evaluateRows(rows, context({ acceptedGuardians: { [rows[0].id]: [rows[1].id, rows[2].id] } }));
    expect(accepted.guardianRowIds).toEqual([rows[1].id]);
    expect(accepted.warnings.map((w) => w.code)).not.toContain('guardian_missing');
    const [skipped] = evaluateRows([rows[0], { ...rows[1], skipped: true }], context({ acceptedGuardians: { [rows[0].id]: [rows[1].id] } }));
    expect(skipped.guardianRowIds).toEqual([]);
  });
});
