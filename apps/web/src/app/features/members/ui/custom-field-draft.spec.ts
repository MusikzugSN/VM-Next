import type { MemberField } from '@vm-web/shared';

import { rawFromValues, valuesFromRaw } from './custom-field-draft';

const field = (id: string, type: MemberField['type'], required = false): MemberField => ({ id, name: id, type, required, purpose: 'x', position: 0, options: [] });
const fields = [field('a', 'text', true), field('b', 'number'), field('c', 'boolean'), field('d', 'multiselect')];

describe('custom field draft (V-2)', () => {
  it('turns stored values into inputs and back', () => {
    const raw = rawFromValues(fields, { a: 'Tuba', b: 2.5, c: true, d: ['x'] });
    expect(raw).toEqual({ a: 'Tuba', b: '2.5', c: 'yes', d: ['x'] });
    expect(valuesFromRaw(fields, { ...raw, b: '3,5' })).toEqual({ values: { a: 'Tuba', b: 3.5, c: true, d: ['x'] }, errors: {} });
  });

  it('keeps an optional yes/no empty and a required one false (V-2)', () => {
    const withRequired = [...fields, field('e', 'boolean', true)];
    expect(rawFromValues(withRequired, {})).toMatchObject({ c: '', e: 'no' });
    expect(valuesFromRaw(withRequired, { a: 'x', c: '', e: '' }).values).toMatchObject({ c: null, e: false });
    expect(valuesFromRaw(withRequired, { a: 'x', c: 'no', e: 'yes' }).values).toMatchObject({ c: false, e: true });
  });

  it('reports missing required values and wrong numbers', () => {
    expect(valuesFromRaw(fields, { a: ' ', b: 'viel', c: '', d: [] }).errors).toEqual({ a: 'required', b: 'invalid_type' });
  });
});
