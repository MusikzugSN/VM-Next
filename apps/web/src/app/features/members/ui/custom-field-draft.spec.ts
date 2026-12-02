import type { MemberField } from '@vm-web/shared';

import { rawFromValues, valuesFromRaw } from './custom-field-draft';

const field = (id: string, type: MemberField['type'], required = false): MemberField => ({ id, name: id, type, required, purpose: 'x', position: 0, options: [] });
const fields = [field('a', 'text', true), field('b', 'number'), field('c', 'boolean'), field('d', 'multiselect')];

describe('custom field draft (V-2)', () => {
  it('turns stored values into inputs and back', () => {
    const raw = rawFromValues(fields, { a: 'Tuba', b: 2.5, c: true, d: ['x'] });
    expect(raw).toEqual({ a: 'Tuba', b: '2.5', c: true, d: ['x'] });
    expect(valuesFromRaw(fields, { ...raw, b: '3,5' })).toEqual({ values: { a: 'Tuba', b: 3.5, c: true, d: ['x'] }, errors: {} });
  });

  it('reports missing required values and wrong numbers', () => {
    expect(valuesFromRaw(fields, { a: ' ', b: 'viel', c: false, d: [] }).errors).toEqual({ a: 'required', b: 'invalid_type' });
  });
});
