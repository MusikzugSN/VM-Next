import { auditEntriesOf } from './audit.interceptor';

const actor = { userId: 'u1', userName: 'Eva', memberId: 'm1' };

describe('auditEntriesOf (V-25)', () => {
  it('writes one entry per read without field', () => {
    expect(auditEntriesOf({ kind: 'read', block: 'master-data', memberParam: 'id' }, actor, [])).toEqual([
      { kind: 'read', userId: 'u1', userName: 'Eva', block: 'master-data', memberId: 'm1', field: null, oldValue: null, newValue: null },
    ]);
  });

  it('writes one read entry per recorded person', () => {
    const entries = auditEntriesOf({ kind: 'read', block: 'membership', memberParam: 'memberId' }, { ...actor, memberId: null }, [
      { field: '', oldValue: null, newValue: null, memberId: 'm2' },
      { field: '', oldValue: null, newValue: null, memberId: 'm3' },
    ]);
    expect(entries.map((e) => [e.memberId, e.field])).toEqual([
      ['m2', null],
      ['m3', null],
    ]);
  });

  it('writes one entry per changed field with old and new value', () => {
    const entries = auditEntriesOf({ kind: 'change', block: 'master-data', memberParam: 'id' }, actor, [
      { field: 'city', oldValue: 'Ulm', newValue: 'Bonn' },
      { field: 'name', oldValue: 'A', newValue: 'B', memberId: 'm2' },
    ]);
    expect(entries.map((e) => [e.memberId, e.field, e.oldValue, e.newValue])).toEqual([
      ['m1', 'city', 'Ulm', 'Bonn'],
      ['m2', 'name', 'A', 'B'],
    ]);
  });

  it('still records a change without recorded fields', () => {
    expect(auditEntriesOf({ kind: 'change', block: 'statute', memberParam: 'id' }, { ...actor, memberId: null }, [])).toHaveLength(1);
  });

  it('keeps list and subject of a mail per recipient (V-45)', () => {
    const entries = auditEntriesOf({ kind: 'mail', block: 'mailing', memberParam: 'id' }, { ...actor, memberId: null }, [{ field: 'mail', oldValue: 'Eltern', newValue: 'Probe', memberId: 'm2' }]);
    expect(entries.map((e) => [e.kind, e.memberId, e.field, e.oldValue, e.newValue])).toEqual([['mail', 'm2', 'mail', 'Eltern', 'Probe']]);
  });
});
