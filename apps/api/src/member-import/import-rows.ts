import {
  ageOn,
  CONSENT_TARGET_PREFIX,
  IMPORT_DATE_FIELDS,
  IMPORT_PERSON_FIELD,
  IMPORT_UPDATE_FIELDS,
  isMinorOn,
  REQUIRED_MEMBER_FIELDS,
  type ImportDefaults,
  type ImportField,
  type ImportGap,
  type ImportMode,
  type ImportRowState,
  type MemberGender,
} from '@vm-web/shared';
import { displayValue, type FieldDef } from '../common/custom-fields';
import type { ImportMappingData } from '../db/schema';
import { suggestHouseholds } from './import-households';
import { fieldTarget, parseCustomValue } from './import-custom-fields';
import { parseImportDate } from './import-table';

export interface ExistingMember {
  id: string;
  memberNumber: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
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
  acceptedGuardians?: Readonly<Record<string, readonly string[]>>;
  defaults?: ImportDefaults;
  takenNumbers?: ReadonlySet<string>;
  customFields?: readonly FieldDef[];
  existingCustomValues?: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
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
  fields: { firstName: string; lastName: string; birthDate: string | null; gender: MemberGender | null; email: string | null; phone: string | null; mobile: string | null; street: string | null; postalCode: string | null; city: string | null; entryDate: string | null };
  statusKey: string;
  statusFrom: string;
  modelKey: string | null;
  ensembleIds: string[];
  guardian: { firstName: string; lastName: string; phone: string | null; email: string | null; street: string | null; postalCode: string | null; city: string | null } | null;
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
  errors: RowError[];
  warnings: { field: string; code: string }[];
  duplicateOf: ExistingMember | null;
  matched: ExistingMember | null;
  changes: { field: string; before: string | null; after: string | null }[];
  familyKey: string | null;
  familyKind: 'family' | 'same-address' | null;
  guardianCandidates: string[];
  guardianRowIds: string[];
  gaps: ImportGap[];
  data: CreateData | null;
}

export interface RowError {
  field: string;
  code: string;
  otherRow?: number;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS: Partial<Record<ImportField, number>> = { memberNumber: 32, firstName: 100, lastName: 100, email: 255, phone: 64, mobile: 64, street: 255, postalCode: 16, city: 100, guardianFirstName: 100, guardianLastName: 100, guardianPhone: 64, guardianEmail: 255, guardianStreet: 255, guardianPostalCode: 16, guardianCity: 100 };
const MASTER: readonly (keyof CreateData['fields'])[] = ['firstName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city', 'entryDate'];

const norm = (value: string | null | undefined) => (value ?? '').trim().toLocaleLowerCase('de').replace(/\s+/g, ' ');
const nameKey = (first: string, last: string, birth: string | null) => `${norm(first)}|${norm(last)}|${birth ?? ''}`;
const personKey = (first: string, last: string) => `${norm(first)}|${norm(last)}`;

interface Lookup {
  byNumber: Map<string, ExistingMember>;
  byName: Map<string, ExistingMember>;
  byPerson: Map<string, ExistingMember[]>;
  seenNumbers: Map<string, number>;
  seenMatched: Map<string, number>;
  seenPersons: Map<string, number>;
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
    seenNumbers: new Map(),
    seenMatched: new Map(),
    seenPersons: new Map(),
  };
  const evaluated = rows.map((row) => evaluateRow(row, context, lookup));
  if (context.mode === 'create') suggestHouseholds(evaluated, context);
  return evaluated;
}

function firstRow(seen: Map<string, number>, key: string, rowNumber: number): number | undefined {
  const first = seen.get(key);
  if (first === undefined) seen.set(key, rowNumber);
  return first;
}

function evaluateRow(row: StoredRow, context: ImportContext, lookup: Lookup): EvaluatedRow {
  const { byNumber, byName } = lookup;
  const values = rowValues(row, context.mapping);
  const errors: RowError[] = [];
  const failed = (field: string) => errors.some((e) => e.field === field);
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
  const base = { id: row.id, rowNumber: row.rowNumber, name, values, warnings: [] as EvaluatedRow['warnings'], duplicateOf: null, matched: null, changes: [], familyKey: null, familyKind: null, guardianCandidates: [], guardianRowIds: [], gaps: [] as ImportGap[] };
  if (row.skipped) return { ...base, state: 'skipped', errors, data: null };

  const birthDate = date('birthDate');
  const defaults = context.mode === 'create' ? context.defaults : undefined;
  const ownEntryDate = date('entryDate');
  const defaultEntryDate = !failed('entryDate') && defaults?.entryDate && (!birthDate || birthDate <= defaults.entryDate) ? defaults.entryDate : null;
  const entryDate = ownEntryDate ?? defaultEntryDate;
  const statusSince = date('statusSince');
  const consentDate = date('consentDate');
  const email = text('email');
  if (email && !EMAIL.test(email)) errors.push({ field: 'email', code: 'invalid_email' });
  const guardianEmail = text('guardianEmail');
  if (guardianEmail && !EMAIL.test(guardianEmail)) errors.push({ field: 'guardianEmail', code: 'invalid_email' });
  if (birthDate && (birthDate > context.today || ageOn(birthDate, context.today) > 120)) errors.push({ field: 'birthDate', code: 'invalid_date' });
  else if (birthDate && entryDate && birthDate > entryDate) errors.push({ field: 'entryDate', code: 'invalid_date' });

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

  const customFields: Record<string, unknown> = {};
  const mappedFields = (context.customFields ?? []).filter((def) => fieldTarget(def.id) in values);
  for (const def of mappedFields) {
    const parsed = parseCustomValue(def, values[fieldTarget(def.id)] ?? null, context.mapping);
    if ('code' in parsed) errors.push({ field: fieldTarget(def.id), code: parsed.code });
    else customFields[def.id] = parsed.value;
  }

  const fields: CreateData['fields'] = {
    firstName,
    lastName,
    birthDate,
    gender: (gender ?? null) as MemberGender | null,
    email,
    phone: text('phone'),
    mobile: text('mobile'),
    street: text('street'),
    postalCode: text('postalCode'),
    city: text('city'),
    entryDate,
  };
  const memberNumber = text('memberNumber');

  if (context.mode === 'update') {
    const matched = (memberNumber && byNumber.get(memberNumber.toLowerCase())) || (firstName && lastName && birthDate ? byName.get(nameKey(firstName, lastName, birthDate)) : undefined) || null;
    if (!matched) return { ...base, state: errors.length ? 'error' : 'unmatched', errors, data: null };
    const otherRow = firstRow(lookup.seenMatched, matched.id, row.rowNumber);
    if (otherRow) errors.push({ field: IMPORT_PERSON_FIELD, code: 'duplicate_in_file', otherRow });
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
    const current = context.existingCustomValues?.get(matched.id) ?? {};
    for (const def of mappedFields) {
      if (!(def.id in customFields)) continue;
      const before = displayValue(def, current[def.id]) || null;
      const after = displayValue(def, customFields[def.id]) || null;
      if (before !== after) changes.push({ field: fieldTarget(def.id), before, after });
    }
    for (const consent of consents) changes.push({ field: `${CONSENT_TARGET_PREFIX}${consent.consentTypeId}`, before: null, after: consent.decision });
    const data: CreateData = { memberNumber: matched.memberNumber, fields, statusKey: '', statusFrom: context.today, modelKey: null, ensembleIds: [], guardian: null, consents, consentDate, customFields };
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
  const warnings = base.warnings;
  const guardianComplete = !!guardianFirst && !!guardianLast;
  if ((guardianFirst || guardianLast) && !guardianComplete) warnings.push({ field: 'guardianLastName', code: 'guardian_incomplete' });
  const guardian = guardianFirst && guardianLast ? { firstName: guardianFirst, lastName: guardianLast, phone: text('guardianPhone'), email: guardianEmail, street: text('guardianStreet'), postalCode: text('guardianPostalCode'), city: text('guardianCity') } : null;
  if (isMinorOn(birthDate, context.today) && !guardian) warnings.push({ field: 'guardianLastName', code: 'guardian_missing' });
  for (const field of REQUIRED_MEMBER_FIELDS) if (!fields[field] && !failed(field)) warnings.push({ field, code: field === 'entryDate' && !statusSince ? 'entry_date_today' : 'missing' });
  for (const def of context.customFields ?? []) if (def.required && customFields[def.id] === undefined && !failed(fieldTarget(def.id))) warnings.push({ field: fieldTarget(def.id), code: 'missing' });
  if (memberNumber && !/^[\p{L}\p{N}._/-]+$/u.test(memberNumber)) errors.push({ field: 'memberNumber', code: 'invalid_value' });
  const number = memberNumber?.toLowerCase();
  const sameNumberRow = number ? firstRow(lookup.seenNumbers, number, row.rowNumber) : undefined;
  if (sameNumberRow) errors.push({ field: 'memberNumber', code: 'duplicate_in_file', otherRow: sameNumberRow });
  else if (number && context.takenNumbers?.has(number) && !byNumber.has(number)) errors.push({ field: 'memberNumber', code: 'number_taken' });

  const defaultStatus = defaults?.statusKey && context.statusKeys.includes(defaults.statusKey) ? defaults.statusKey : null;
  const defaultModel = defaults?.modelKey && context.modelKeys.includes(defaults.modelKey) ? defaults.modelKey : null;
  if (!values['ensembles']) ensembleIds.push(...(defaults?.ensembleIds ?? []).filter((id) => context.ensembleIds.includes(id)));
  if (values['status'] && status === null) warnings.push({ field: 'status', code: 'status_default' });
  const gaps = base.gaps;
  if (!values['model'] && !defaultModel) gaps.push('membership');
  if (!values['ensembles'] && !ensembleIds.length) gaps.push('ensemble');
  if (!entryDate) gaps.push('entryDate');
  if (!status && !defaultStatus) gaps.push('status');

  const data: CreateData = {
    memberNumber,
    fields,
    statusKey: status || defaultStatus || context.defaultStatusKey,
    statusFrom: statusSince ?? entryDate ?? context.today,
    modelKey: values['model'] ? model || null : defaultModel,
    ensembleIds,
    guardian,
    consents,
    consentDate,
    customFields,
  };
  const key = nameKey(firstName, lastName, birthDate);
  const samePersonRow = firstName && lastName ? firstRow(lookup.seenPersons, key, row.rowNumber) : undefined;
  if (samePersonRow) errors.push({ field: IMPORT_PERSON_FIELD, code: 'duplicate_in_file', otherRow: samePersonRow });
  if (errors.length) return { ...base, state: 'error', errors, data };
  const duplicateOf = (memberNumber && byNumber.get(memberNumber.toLowerCase())) || samePerson(lookup, firstName, lastName, birthDate) || null;
  if (duplicateOf && (!row.included || (memberNumber && byNumber.has(memberNumber.toLowerCase())))) return { ...base, state: 'duplicate', errors, duplicateOf, data };
  return { ...base, state: 'ok', errors, duplicateOf, data };
}

export function countGaps(rows: readonly EvaluatedRow[], context: ImportContext): Record<ImportGap, number> {
  const open = rows.filter((r) => r.state !== 'skipped');
  const count = (gap: ImportGap) => open.filter((r) => r.gaps.includes(gap)).length;
  const inFamily = open.filter((r) => r.gaps.includes('membership') && r.familyKey && context.acceptedFamilies[r.familyKey]).length;
  return { membership: count('membership') - inFamily, ensemble: count('ensemble'), entryDate: count('entryDate'), status: count('status') };
}
