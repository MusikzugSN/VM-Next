import { diffFields } from './field-diff';

describe('diffFields (V-25)', () => {
  it('lists changed, added and removed fields with old and new value', () => {
    expect(diffFields({ name: 'Anna', city: 'Ulm', zip: '89073' }, { name: 'Anna', city: 'Bonn', phone: '0228' })).toEqual([
      { field: 'city', oldValue: 'Ulm', newValue: 'Bonn' },
      { field: 'zip', oldValue: '89073', newValue: null },
      { field: 'phone', oldValue: null, newValue: '0228' },
    ]);
  });

  it('compares structured values as JSON', () => {
    expect(diffFields({ limits: { a: 1 } }, { limits: { a: 1 } })).toEqual([]);
    expect(diffFields({ limits: { a: 1 } }, { limits: { a: 2 } })).toEqual([{ field: 'limits', oldValue: '{"a":1}', newValue: '{"a":2}' }]);
  });

  it('handles a missing side as creation or deletion', () => {
    expect(diffFields(null, { name: 'Anna' })).toEqual([{ field: 'name', oldValue: null, newValue: 'Anna' }]);
  });
});
