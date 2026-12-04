import type { CustomFieldValue, CustomFieldValues, MemberField } from '@vm-web/shared';

export type CustomFieldRaw = Record<string, string | string[]>;

export function rawFromValues(fields: readonly MemberField[], values: CustomFieldValues): CustomFieldRaw {
  const raw: CustomFieldRaw = {};
  for (const field of fields) {
    const value = values[field.id];
    if (field.type === 'multiselect') raw[field.id] = Array.isArray(value) ? value.map(String) : [];
    else if (field.type === 'boolean') raw[field.id] = value === true ? 'yes' : value === false || field.required ? 'no' : '';
    else raw[field.id] = value === null || value === undefined ? '' : String(value);
  }
  return raw;
}

export function valuesFromRaw(fields: readonly MemberField[], raw: CustomFieldRaw): { values: CustomFieldValues; errors: Record<string, string> } {
  const values: CustomFieldValues = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const input = raw[field.id];
    let value: CustomFieldValue = null;
    if (field.type === 'multiselect') value = Array.isArray(input) && input.length ? input : null;
    else if (field.type === 'boolean') value = input === 'yes' ? true : input === 'no' || field.required ? false : null;
    else if (field.type === 'number') {
      const text = typeof input === 'string' ? input.trim().replace(',', '.') : '';
      if (text) {
        const n = Number(text);
        if (Number.isNaN(n)) errors[field.id] = 'invalid_type';
        else value = n;
      }
    } else value = typeof input === 'string' && input.trim() ? input.trim() : null;
    if (field.required && field.type !== 'boolean' && value === null && !errors[field.id]) errors[field.id] = 'required';
    values[field.id] = value;
  }
  return { values, errors };
}
