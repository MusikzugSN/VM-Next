import { FIELD_TARGET_PREFIX, type CustomFieldType } from '@vm-web/shared';
import type { FieldDef } from '../common/custom-fields';
import type { ImportMappingData } from '../db/schema';
import { parseImportDate } from './import-table';
import { CONSENT_ALIASES } from './import-texts';

export const SELECT_SUGGESTION_MAX = 20;
const NUMBER = /^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$|^-?\d+\.\d+$/;
const norm = (value: string) => value.trim().toLocaleLowerCase('de');

export const fieldTarget = (fieldId: string) => `${FIELD_TARGET_PREFIX}${fieldId}`;

export function splitMulti(value: string): string[] {
  return value
    .split(/[,;/]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function parseImportNumber(value: string): number | null {
  const text = value.trim().replace(/\s/g, '');
  if (!NUMBER.test(text)) return null;
  const normalized = text.includes(',') || /^-?\d{1,3}(\.\d{3})+$/.test(text) ? text.replace(/\./g, '').replace(',', '.') : text;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function parseBoolean(value: string): boolean | null {
  const mapped = CONSENT_ALIASES[norm(value)];
  return mapped === 'yes' ? true : mapped === 'no' ? false : null;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseCustomValue(def: FieldDef, raw: string | null, mapping: ImportMappingData): { value: unknown } | { code: string } {
  if (raw === null || !raw.trim()) return { value: null };
  const text = raw.trim();
  const table = mapping.valueMapping[fieldTarget(def.id)] ?? {};
  const option = (part: string) => (part in table ? table[part] : undefined);
  switch (def.type) {
    case 'text':
      return { value: text };
    case 'link':
      return isHttpUrl(text) ? { value: text } : { code: 'invalid_format' };
    case 'number': {
      const number = parseImportNumber(text);
      return number === null ? { code: 'invalid_number' } : { value: number };
    }
    case 'date': {
      const date = parseImportDate(text);
      return date === 'invalid' ? { code: 'invalid_date' } : { value: date };
    }
    case 'boolean': {
      const flag = parseBoolean(text);
      return flag === null ? { code: 'unknown_value' } : { value: flag };
    }
    case 'select': {
      const id = option(text);
      if (id === undefined || (id !== null && !def.options.some((o) => o.id === id))) return { code: 'unknown_value' };
      return { value: id };
    }
    case 'multiselect': {
      const ids: string[] = [];
      for (const part of splitMulti(text)) {
        const id = option(part);
        if (id === undefined || (id !== null && !def.options.some((o) => o.id === id))) return { code: 'unknown_value' };
        if (id && !ids.includes(id)) ids.push(id);
      }
      return { value: ids.length ? ids : null };
    }
  }
}

export function suggestFieldType(values: readonly string[]): CustomFieldType {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (!filled.length) return 'text';
  if (filled.every((v) => parseBoolean(v) !== null)) return 'boolean';
  if (filled.every((v) => /\d/.test(v) && parseImportDate(v) !== 'invalid')) return 'date';
  if (filled.every((v) => parseImportNumber(v) !== null)) return 'number';
  if (filled.every((v) => isHttpUrl(v))) return 'link';
  const distinct = new Set(filled.map(norm));
  if (distinct.size <= SELECT_SUGGESTION_MAX && distinct.size * 2 <= filled.length) return 'select';
  return 'text';
}

export function optionLabels(type: CustomFieldType, values: readonly string[]): string[] {
  if (type !== 'select' && type !== 'multiselect') return [];
  const labels = new Map<string, string>();
  for (const value of values) {
    for (const part of type === 'multiselect' ? splitMulti(value) : [value.trim()]) if (part && !labels.has(norm(part))) labels.set(norm(part), part.slice(0, 100));
  }
  return [...labels.values()];
}

export function suggestOption(def: FieldDef, value: string): string | null {
  return def.options.find((o) => norm(o.label) === norm(value))?.id ?? null;
}
