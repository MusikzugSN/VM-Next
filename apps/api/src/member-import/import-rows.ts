import {
  ageOn,
  CONSENT_TARGET_PREFIX,
  IMPORT_DATE_FIELDS,
  IMPORT_UPDATE_FIELDS,
  isMinorOn,
  type ImportField,
  type ImportMode,
  type ImportRowState,
  memberFieldTarget,
  type MemberField,
  type MemberGender,
} from '@vm-web/shared';
import type { ImportMappingData } from '../db/schema';
import { validateCustomValues } from '../scores/custom-fields';
import { parseImportDate } from './import-parser';

export interface ExistingMember {
  id: string;
  memberNumber: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  street: string | null;
  postalCode: string | null;
  city: string | null;
  entryDate: string | null;
}

export interface ImportContext {
  mode: ImportMode;
  mapping: ImportMappingData;
  today: string;
  statusKeys: readonly string[];
  defaultStatusKey: string;
  modelKeys: readonly string[];
  familyModelKey: string | null;
  ensembleIds: readonly string[];
  consentTypeIds: readonly string[];
  existing: readonly ExistingMember[];
  acceptedFamilies: Readonly<Record<string, boolean>>;
  customFields?: readonly MemberField[];
  takenNumbers?: ReadonlySet<string>;
}

export interface StoredRow {
  id: string;
  rowNumber: number;
  raw: string[];
  edits: Record<string, string | null> | null;
  skipped: boolean;
  included: boolean;
}

export interface CreateData {
  memberNumber: string | null;
  fields: { firstName: string; lastName: string; birthDate: string | null; gender: MemberGender | null; email: string | null; phone: string | null; street: string | null; postalCode: string | null; city: string | null; entryDate: string | null };
  statusKey: string;
  statusFrom: string;
  modelKey: string | null;
  ensembleIds: string[];
  guardian: { firstName: string; lastName: string; phone: string | null; email: string | null } | null;
  consents: { consentTypeId: string; decision: 'granted' | 'revoked' }[];
  consentDate: string | null;
  customFields: Record<string, unknown>;
}

export interface EvaluatedRow {
  id: string;
  rowNumber: number;
  state: ImportRowState;
  name: string;
  values: Record<string, string | null>;
  errors: { field: string; code: string }[];
  duplicateOf: ExistingMember | null;
  matched: ExistingMember | null;
  changes: { field: string; before: string | null; after: string | null }[];
  familyKey: string | null;
  data: CreateData | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS: Partial<Record<ImportField, number>> = { memberNumber: 32, firstName: 100, lastName: 100, email: 255, phone: 64, street: 255, postalCode: 16, city: 100, guardianFirstName: 100, guardianLastName: 100, guardianPhone: 64, guardianEmail: 255 };
const MASTER: readonly (keyof CreateData['fields'])[] = ['firstName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'street', 'postalCode', 'city', 'entryDate'];

const norm = (value: string | null | undefined) => (value ?? '').trim().toLocaleLowerCase('de').replace(/\s+/g, ' ');
const YES = new Set(['ja', 'j', 'yes', 'y', 'x', '1', 'true', 'wahr']);
const NO = new Set(['nein', 'n', 'no', '0', 'false', 'falsch']);

export function parseFieldValue(field: MemberField, raw: string): unknown | undefined {
  const text = raw.trim();
  if (!text) return null;
  const option = (label: string) => field.options.find((o) => o.label.toLocaleLowerCase('de') === label.trim().toLocaleLowerCase('de'))?.id;
  switch (field.type) {
    case 'number': {
      const value = Number(text.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      return Number.isFinite(value) ? value : undefined;
    }
    case 'date': {
      const value = parseImportDate(text);
      return value === 'invalid' ? undefined : value;
    }
    case 'boolean': {
      const lower = text.toLocaleLowerCase('de');
      return YES.has(lower) ? true : NO.has(lower) ? false : undefined;
    }
    case 'select':
      return option(text);
    case 'multiselect': {
      const ids = text.split(/[,;]/).filter((p) => p.trim()).map(option);
      return ids.some((id) => id === undefined) ? undefined : ids;
    }
    default:
      return text;
  }
}

function customFieldsOf(fields: readonly MemberField[], values: Record<string, string | null>, errors: { field: string; code: string }[]): Record<string, unknown> {
  const mapped = fields.filter((f) => memberFieldTarget(f.id) in values);
  const input: Record<string, unknown> = {};
  for (const field of mapped) {
    const target = memberFieldTarget(field.id);
    const value = parseFieldValue(field, values[target] ?? '');
    if (value === undefined) errors.push({ field: target, code: field.type === 'select' || field.type === 'multiselect' ? 'unknown_value' : 'invalid_value' });
    else input[field.id] = value;
  }
  const result = validateCustomValues(mapped, input, '');
  for (const error of result.errors) if (error.code !== 'required') errors.push({ field: memberFieldTarget(error.path.slice(1)), code: 'invalid_value' });
  return result.values;
}

const nameKey = (first: string, last: string, birth: string | null) => `${norm(first)}|${norm(last)}|${birth ?? ''}`;
const personKey = (first: string, last: string) => `${norm(first)}|${norm(last)}`;

interface Lookup {
  byNumber: Map<string, ExistingMember>;
  byName: Map<string, ExistingMember>;
  byPerson: Map<string, ExistingMember[]>;
  seenNumbers: Set<string>;
  seenMatched: Set<string>;
}

function samePerson(lookup: Lookup, first: string, last: string, birth: string | null): ExistingMember | undefined {
  return lookup.byPerson.get(personKey(first, last))?.find((m) => !birth || !m.birthDate || m.birthDate === birth);
}

export function rowValues(row: StoredRow, mapping: ImportMappingData): Record<string, string | null> {
  const values: Record<string, string | null> = {};
  for (const [index, target] of Object.entries(mapping.columns)) {
    if (!target) continue;
    const raw = (row.raw[Number(index)] ?? '').trim();
    values[target] = values[target] ? values[target] : raw || null;
  }
  for (const [target, value] of Object.entries(row.edits ?? {})) values[target] = value?.trim() || null;
  return values;
}

function mapValue(field: string, raw: string | null, mapping: ImportMappingData): string | null | undefined {
  if (raw === null) return null;
  const table = mapping.valueMapping[field] ?? {};
  return raw in table ? table[raw] : undefined;
}

export function evaluateRows(rows: readonly StoredRow[], context: ImportContext): EvaluatedRow[] {
  const byPerson = new Map<string, ExistingMember[]>();
  for (const m of context.existing) byPerson.set(personKey(m.firstName, m.lastName), [...(byPerson.get(personKey(m.firstName, m.lastName)) ?? []), m]);
  const lookup: Lookup = {
    byNumber: new Map(context.existing.map((m) => [m.memberNumber.toLowerCase(), m])),
    byName: new Map(context.existing.map((m) => [nameKey(m.firstName, m.lastName, m.birthDate), m])),
    byPerson,
    seenNumbers: new Set(),
    seenMatched: new Set(),
  };
  const seen = new Set<string>();
  const evaluated = rows.map((row) => evaluateRow(row, context, lookup, seen));
  if (context.mode === 'create' && context.familyModelKey) {
    const groups = new Map<string, EvaluatedRow[]>();
    for (const row of evaluated) {
      if (row.state !== 'ok' || !row.data?.fields.street || !row.data.fields.postalCode || !row.data.fields.city) continue;
      const key = `${norm(row.data.fields.street)}|${norm(row.data.fields.postalCode)}|${norm(row.data.fields.city)}`;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    for (const [key, group] of groups) {
      if (group.length < 2) continue;
      for (const row of group) row.familyKey = key;
    }
  }
  return evaluated;
}

function evaluateRow(row: StoredRow, context: ImportContext, lookup: Lookup, seen: Set<string>): EvaluatedRow {
  const { byNumber, byName } = lookup;
  const values = rowValues(row, context.mapping);
  const errors: { field: string; code: string }[] = [];
  const text = (field: ImportField) => {
    const value = values[field] ?? null;
    const limit = LIMITS[field];
    if (value && limit && value.length > limit) errors.push({ field, code: 'too_long' });
    return value;
  };
  const date = (field: (typeof IMPORT_DATE_FIELDS)[number]) => {
    const parsed = parseImportDate(values[field] ?? '');
    if (parsed === 'invalid') {
      errors.push({ field, code: 'invalid_date' });
      return null;
    }
    return parsed;
  };
  const firstName = text('firstName') ?? '';
  const lastName = text('lastName') ?? '';
  const name = `${firstName} ${lastName}`.trim();
  const base = { id: row.id, rowNumber: row.rowNumber, name, values, duplicateOf: null, matched: null, changes: [], familyKey: null };
  if (row.skipped) return { ...base, state: 'skipped', errors, data: null };

  const birthDate = date('birthDate');
  const entryDate = date('entryDate');
  const statusSince = date('statusSince');
  const consentDate = date('consentDate');
  const email = text('email');
  if (email && !EMAIL.test(email)) errors.push({ field: 'email', code: 'invalid_email' });
  const guardianEmail = text('guardianEmail');
  if (guardianEmail && !EMAIL.test(guardianEmail)) errors.push({ field: 'guardianEmail', code: 'invalid_email' });
  if (birthDate && (birthDate > context.today || ageOn(birthDate, context.today) > 120)) errors.push({ field: 'birthDate', code: 'invalid_date' });

  const gender = mapValue('gender', values['gender'] ?? null, context.mapping);
  if (gender === undefined) errors.push({ field: 'gender', code: 'unknown_value' });

  const consents: CreateData['consents'] = [];
  for (const typeId of context.consentTypeIds) {
    const target = `${CONSENT_TARGET_PREFIX}${typeId}`;
    if (!(target in values)) continue;
    const decision = mapValue('consent', values[target], context.mapping);
    if (decision === undefined) errors.push({ field: target, code: 'unknown_value' });
    else if (decision === 'yes' || decision === 'no') consents.push({ consentTypeId: typeId, decision: decision === 'yes' ? 'granted' : 'revoked' });
  }
  if (consents.length && !consentDate) errors.push({ field: 'consentDate', code: 'required' });

  const fields: CreateData['fields'] = {
    firstName,
    lastName,
    birthDate,
    gender: (gender ?? null) as MemberGender | null,
    email,
    phone: text('phone'),
    street: text('street'),
    postalCode: text('postalCode'),
    city: text('city'),
    entryDate,
  };
  const memberNumber = text('memberNumber');

  if (context.mode === 'update') {
    const matched = (memberNumber && byNumber.get(memberNumber.toLowerCase())) || (firstName && lastName && birthDate ? byName.get(nameKey(firstName, lastName, birthDate)) : undefined) || null;
    if (!matched) return { ...base, state: errors.length ? 'error' : 'unmatched', errors, data: null };
    if (lookup.seenMatched.has(matched.id)) errors.push({ field: memberNumber ? 'memberNumber' : 'lastName', code: 'duplicate_in_file' });
    lookup.seenMatched.add(matched.id);
    const changes: EvaluatedRow['changes'] = [];
    for (const field of IMPORT_UPDATE_FIELDS) {
      if (field === 'memberNumber' || field === 'consentDate' || !(field in values)) continue;
      const key = field as keyof CreateData['fields'];
      if (!MASTER.includes(key)) continue;
      const after = fields[key] ?? null;
      const before = (matched[key as keyof ExistingMember] as string | null) ?? null;
      if ((key === 'firstName' || key === 'lastName') && !after) continue;
      if (after !== before) changes.push({ field, before, after });
    }
    for (const consent of consents) changes.push({ field: `${CONSENT_TARGET_PREFIX}${consent.consentTypeId}`, before: null, after: consent.decision });
    const data: CreateData = { memberNumber: matched.memberNumber, fields, statusKey: '', statusFrom: context.today, modelKey: null, ensembleIds: [], guardian: null, consents, consentDate, customFields: {} };
    const state: ImportRowState = errors.length ? 'error' : changes.length ? 'ok' : 'unchanged';
    return { ...base, name: name || `${matched.firstName} ${matched.lastName}`, matched, state, errors, changes, data };
  }

  if (!firstName) errors.push({ field: 'firstName', code: 'required' });
  if (!lastName) errors.push({ field: 'lastName', code: 'required' });
  const status = mapValue('status', values['status'] ?? null, context.mapping);
  if (status === undefined || (status && !context.statusKeys.includes(status))) errors.push({ field: 'status', code: 'unknown_value' });
  const model = mapValue('model', values['model'] ?? null, context.mapping);
  if (model === undefined || (model && !context.modelKeys.includes(model))) errors.push({ field: 'model', code: 'unknown_value' });
  const ensembleIds: string[] = [];
  for (const part of (values['ensembles'] ?? '').split(/[,;/]/).map((p) => p.trim()).filter(Boolean)) {
    const id = mapValue('ensembles', part, context.mapping);
    if (id === undefined || (id && !context.ensembleIds.includes(id))) errors.push({ field: 'ensembles', code: 'unknown_value' });
    else if (id && !ensembleIds.includes(id)) ensembleIds.push(id);
  }
  const guardianFirst = text('guardianFirstName');
  const guardianLast = text('guardianLastName');
  const guardian = guardianFirst || guardianLast ? { firstName: guardianFirst ?? '', lastName: guardianLast ?? '', phone: text('guardianPhone'), email: guardianEmail } : null;
  if (guardian && (!guardian.firstName || !guardian.lastName)) errors.push({ field: 'guardianLastName', code: 'required' });
  if (isMinorOn(birthDate, context.today) && !guardian) errors.push({ field: 'guardianLastName', code: 'guardian_required' });
  if (memberNumber && !/^[\p{L}\p{N}._/-]+$/u.test(memberNumber)) errors.push({ field: 'memberNumber', code: 'invalid_value' });
  const customFields = customFieldsOf(context.customFields ?? [], values, errors);
  const number = memberNumber?.toLowerCase();
  if (number && lookup.seenNumbers.has(number)) errors.push({ field: 'memberNumber', code: 'duplicate_in_file' });
  else if (number && context.takenNumbers?.has(number) && !byNumber.has(number)) errors.push({ field: 'memberNumber', code: 'number_taken' });
  if (number) lookup.seenNumbers.add(number);

  const data: CreateData = {
    memberNumber,
    fields,
    statusKey: status || context.defaultStatusKey,
    statusFrom: statusSince ?? entryDate ?? context.today,
    modelKey: model ?? null,
    ensembleIds,
    guardian,
    consents,
    consentDate,
    customFields,
  };
  const key = nameKey(firstName, lastName, birthDate);
  const inFile = !!firstName && !!lastName && seen.has(key);
  if (firstName && lastName) seen.add(key);
  if (inFile) errors.push({ field: 'lastName', code: 'duplicate_in_file' });
  if (errors.length) return { ...base, state: 'error', errors, data };
  const duplicateOf = (memberNumber && byNumber.get(memberNumber.toLowerCase())) || samePerson(lookup, firstName, lastName, birthDate) || null;
  if (duplicateOf && (!row.included || (memberNumber && byNumber.has(memberNumber.toLowerCase())))) return { ...base, state: 'duplicate', errors, duplicateOf, data };
  return { ...base, state: 'ok', errors, duplicateOf, data };
}
