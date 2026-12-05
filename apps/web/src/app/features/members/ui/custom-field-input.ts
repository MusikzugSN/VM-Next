import type { CustomFieldValue, CustomFieldValues, MemberField } from '@vm-web/shared';

export type CustomFieldInput = Record<string, string | string[] | boolean>;

export function customInputOf(fields: readonly MemberField[], values: CustomFieldValues): CustomFieldInput {
  const input: CustomFieldInput = {};
  for (const field of fields) {
    const value = values[field.id];
    if (field.type === 'multiselect') input[field.id] = Array.isArray(value) ? value.map(String) : [];
    else if (field.type === 'boolean') input[field.id] = value === true;
    else input[field.id] = value === null || value === undefined ? '' : String(value);
  }
  return input;
}

export function customValuesOf(fields: readonly MemberField[], input: CustomFieldInput): { values: CustomFieldValues; errors: Record<string, string> } {
  const values: CustomFieldValues = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const raw = input[field.id];
    const key = `customFields/${field.id}`;
    let value: CustomFieldValue = null;
    if (field.type === 'multiselect') value = Array.isArray(raw) && raw.length ? raw : null;
    else if (field.type === 'boolean') value = raw === true;
    else if (field.type === 'number') {
      const text = typeof raw === 'string' ? raw.trim().replace(',', '.') : '';
      const number = text ? Number(text) : null;
      if (number !== null && Number.isNaN(number)) errors[key] = 'invalid_type';
      else value = number;
    } else value = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    if (field.required && field.type !== 'boolean' && value === null && !errors[key]) errors[key] = 'required';
    values[field.id] = value;
  }
  return { values, errors };
}

export function sameCustomInput(a: CustomFieldInput, b: CustomFieldInput): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
