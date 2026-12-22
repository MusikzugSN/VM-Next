import { CONSENT_TARGET_PREFIX, FIELD_TARGET_PREFIX, IMPORT_PERSON_FIELD, type ImportField, type ImportRow } from '@vm-web/shared';

export const IMPORT_FIELD_ORDER: readonly ImportField[] = [
  'memberNumber',
  'firstName',
  'lastName',
  'birthDate',
  'gender',
  'street',
  'postalCode',
  'city',
  'email',
  'phone',
  'mobile',
  'entryDate',
  'status',
  'statusSince',
  'model',
  'ensembles',
  'guardianFirstName',
  'guardianLastName',
  'guardianPhone',
  'guardianEmail',
  'guardianStreet',
  'guardianPostalCode',
  'guardianCity',
  'consentDate',
];

function rank(field: string): number {
  const index = (IMPORT_FIELD_ORDER as readonly string[]).indexOf(field);
  if (index >= 0) return index;
  return IMPORT_FIELD_ORDER.length + (field.startsWith(CONSENT_TARGET_PREFIX) ? 0 : 1);
}

export function editableFields(row: ImportRow): string[] {
  const fields = new Set([...Object.keys(row.values), ...row.errors.map((e) => e.field), ...row.warnings.map((w) => w.field)]);
  fields.delete(IMPORT_PERSON_FIELD);
  return [...fields].sort((a, b) => rank(a) - rank(b));
}

export function importFieldKey(field: string): string {
  if (field.startsWith(CONSENT_TARGET_PREFIX)) return 'members.import.mapping.consentShort';
  if (field.startsWith(FIELD_TARGET_PREFIX)) return 'members.import.mapping.custom';
  return `members.import.fields.${field}`;
}
