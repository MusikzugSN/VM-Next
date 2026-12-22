import * as z from 'zod';
import { idSchema, isoDateSchema, isoDateTimeSchema, shortNameSchema } from '../common/ids.schema';
import { memberFieldPurposeSchema } from '../member-settings/member-fields.schema';
import { customFieldTypeSchema } from '../scores/field-definitions.schema';

export const IMPORT_MODES = ['create', 'update'] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];
export const IMPORT_LIMITS = { rows: 2000, columns: 500, cellLength: 500, requestBytes: 10 * 1024 * 1024, fileName: 255, distinctValues: 50, rollbackDays: { min: 1, max: 60 } } as const;

export const IMPORT_TEXT_FIELDS = ['memberNumber', 'firstName', 'lastName', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city', 'guardianFirstName', 'guardianLastName', 'guardianPhone', 'guardianEmail', 'guardianStreet', 'guardianPostalCode', 'guardianCity'] as const;
export const IMPORT_DATE_FIELDS = ['birthDate', 'entryDate', 'statusSince', 'consentDate'] as const;
export const IMPORT_VALUE_FIELDS = ['gender', 'status', 'model', 'ensembles'] as const;
export const IMPORT_FIELDS = [...IMPORT_TEXT_FIELDS, ...IMPORT_DATE_FIELDS, ...IMPORT_VALUE_FIELDS] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ImportValueField = (typeof IMPORT_VALUE_FIELDS)[number];
export const IMPORT_UPDATE_FIELDS: readonly ImportField[] = ['memberNumber', 'firstName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city', 'entryDate', 'consentDate'];
export const IMPORT_PERSON_FIELD = 'person';
export const CONSENT_TARGET_PREFIX = 'consent:';
export const FIELD_TARGET_PREFIX = 'field:';

const customFieldTargetSchema = z.string().regex(/^field:[0-9a-f-]{36}$/);
export const importTargetSchema = z.union([z.enum(IMPORT_FIELDS), z.string().regex(/^consent:[0-9a-f-]{36}$/), customFieldTargetSchema]);
export type ImportTarget = z.infer<typeof importTargetSchema>;

export const importRunParamsSchema = z.object({ runId: idSchema });
export type ImportRunParams = z.infer<typeof importRunParamsSchema>;

const importCellSchema = z.string().max(IMPORT_LIMITS.cellLength);

export const importUploadBodySchema = z.object({
  mode: z.enum(IMPORT_MODES),
  fileName: z.string().trim().min(1).max(IMPORT_LIMITS.fileName),
  columns: z.array(importCellSchema).min(1).max(IMPORT_LIMITS.columns),
  rows: z.array(z.array(importCellSchema).max(IMPORT_LIMITS.columns)).min(1).max(IMPORT_LIMITS.rows),
});
export type ImportUploadBody = z.infer<typeof importUploadBodySchema>;

export const importUploadResponseSchema = z.object({ runId: idSchema, columns: z.array(z.string()), rowCount: z.number().int() });
export type ImportUploadResponse = z.infer<typeof importUploadResponseSchema>;

const importRunStateSchema = z.enum(['uploaded', 'validated', 'committed', 'rolled-back']);

const option = z.object({ value: z.string(), label: z.string() });

export const importMappingResponseSchema = z.object({
  runId: idSchema,
  mode: z.enum(IMPORT_MODES),
  state: importRunStateSchema,
  fileName: z.string(),
  rowCount: z.number().int(),
  columns: z.array(z.object({ index: z.number().int(), header: z.string(), target: importTargetSchema.nullable(), samples: z.array(z.string()), distinct: z.array(z.string()), suggestedType: customFieldTypeSchema })),
  targets: z.array(z.object({ key: importTargetSchema, kind: z.enum(['text', 'date', 'value', 'consent', 'custom']), required: z.boolean(), label: z.string().nullable(), fieldType: customFieldTypeSchema.nullable() })),
  values: z.object({ gender: z.array(option), status: z.array(option), model: z.array(option), ensembles: z.array(option), consent: z.array(option), fields: z.record(z.string(), z.array(option)) }),
  defaultStatus: z.object({ key: z.string(), name: z.string() }).nullable(),
  canCreateFields: z.boolean(),
  valueMapping: z.record(z.string(), z.record(z.string(), z.string().nullable())),
});
export type ImportMappingResponse = z.infer<typeof importMappingResponseSchema>;

export const setImportMappingBodySchema = z.object({
  columns: z.array(z.object({ index: z.number().int().min(0), target: importTargetSchema.nullable() })).max(IMPORT_LIMITS.columns),
  valueMapping: z.record(z.string().regex(/^(gender|status|model|ensembles|consent|field:[0-9a-f-]{36})$/), z.record(z.string().max(IMPORT_LIMITS.cellLength), z.string().max(64).nullable())),
  saveMapping: z.boolean(),
});
export type SetImportMappingBody = z.infer<typeof setImportMappingBodySchema>;

export const createImportFieldsBodySchema = z.object({
  fields: z
    .array(z.object({ index: z.number().int().min(0), name: shortNameSchema, type: customFieldTypeSchema, purpose: memberFieldPurposeSchema }))
    .min(1)
    .max(IMPORT_LIMITS.columns),
});
export type CreateImportFieldsBody = z.infer<typeof createImportFieldsBodySchema>;

export const createImportFieldsResponseSchema = z.object({
  mapping: importMappingResponseSchema,
  created: z.array(z.object({ index: z.number().int(), target: importTargetSchema, valueMapping: z.record(z.string(), z.string().nullable()) })),
});
export type CreateImportFieldsResponse = z.infer<typeof createImportFieldsResponseSchema>;

export const IMPORT_ROW_STATES = ['ok', 'error', 'duplicate', 'unmatched', 'unchanged', 'skipped'] as const;
export type ImportRowState = (typeof IMPORT_ROW_STATES)[number];
export const IMPORT_FILTERS = ['all', 'error', 'duplicate', 'family', 'unmatched', 'ok'] as const;

export const importPreviewQuerySchema = z.object({ filter: z.enum(IMPORT_FILTERS).default('all') });
export type ImportPreviewQuery = z.infer<typeof importPreviewQuerySchema>;

export const importRowSchema = z.object({
  id: idSchema,
  rowNumber: z.number().int(),
  state: z.enum(IMPORT_ROW_STATES),
  name: z.string(),
  values: z.record(z.string(), z.string().nullable()),
  errors: z.array(z.object({ field: z.string(), code: z.string(), otherRow: z.number().int().optional() })),
  warnings: z.array(z.object({ field: z.string(), code: z.string() })),
  duplicateOf: z.object({ id: idSchema, name: z.string(), memberNumber: z.string() }).nullable(),
  matched: z.object({ id: idSchema, name: z.string(), memberNumber: z.string() }).nullable(),
  changes: z.array(z.object({ field: z.string(), before: z.string().nullable(), after: z.string().nullable() })),
  familyKey: z.string().nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importDefaultsSchema = z.object({
  modelKey: z.string().max(64).nullable(),
  ensembleIds: z.array(idSchema).max(100),
  statusKey: z.string().max(64).nullable(),
  entryDate: isoDateSchema.nullable(),
});
export type ImportDefaults = z.infer<typeof importDefaultsSchema>;
export const NO_IMPORT_DEFAULTS: ImportDefaults = { modelKey: null, ensembleIds: [], statusKey: null, entryDate: null };

export const IMPORT_GAPS = ['membership', 'ensemble', 'entryDate', 'status'] as const;
export type ImportGap = (typeof IMPORT_GAPS)[number];

export const importPreviewResponseSchema = z.object({
  runId: idSchema,
  mode: z.enum(IMPORT_MODES),
  state: importRunStateSchema,
  counts: z.object({ ok: z.number().int(), error: z.number().int(), duplicate: z.number().int(), unmatched: z.number().int(), unchanged: z.number().int(), skipped: z.number().int(), families: z.number().int() }),
  families: z.array(z.object({ key: z.string(), kind: z.enum(['family', 'same-address']), address: z.string(), names: z.array(z.string()), accepted: z.boolean() })),
  familyModel: z.object({ key: z.string(), name: z.string() }).nullable(),
  guardians: z.array(z.object({ childRowId: idSchema, childName: z.string(), candidates: z.array(z.object({ rowId: idSchema, name: z.string(), accepted: z.boolean() })) })),
  gaps: z.object({ membership: z.number().int(), ensemble: z.number().int(), entryDate: z.number().int(), status: z.number().int() }),
  defaults: importDefaultsSchema,
  defaultOptions: z.object({ models: z.array(option), ensembles: z.array(option), statuses: z.array(option) }),
  defaultStatus: z.object({ key: z.string(), name: z.string() }).nullable(),
  rows: z.array(importRowSchema),
});
export type ImportPreviewResponse = z.infer<typeof importPreviewResponseSchema>;

export const resolveImportRowBodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('skip'), rowId: idSchema }),
  z.object({ action: z.literal('include'), rowId: idSchema }),
  z.object({ action: z.literal('edit'), rowId: idSchema, values: z.record(z.string(), z.string().max(255).nullable()) }),
]);
export type ResolveImportRowBody = z.infer<typeof resolveImportRowBodySchema>;

export const acceptFamilyBodySchema = z.object({ familyKey: z.string().min(1).max(500), accept: z.boolean() });
export type AcceptFamilyBody = z.infer<typeof acceptFamilyBodySchema>;

export const acceptGuardianBodySchema = z.object({ childRowId: idSchema, guardianRowId: idSchema, accept: z.boolean() });
export type AcceptGuardianBody = z.infer<typeof acceptGuardianBodySchema>;

export const importCommitResponseSchema = z.object({ created: z.number().int(), updated: z.number().int(), skipped: z.number().int(), memberIds: z.array(idSchema), rollbackUntil: isoDateTimeSchema });
export type ImportCommitResponse = z.infer<typeof importCommitResponseSchema>;

export const importRollbackSchema = z.object({ state: z.enum(['possible', 'expired', 'edited', 'none']), blockedCount: z.number().int(), until: isoDateTimeSchema.nullable() });
export type ImportRollback = z.infer<typeof importRollbackSchema>;

export const importRollbackBlockersResponseSchema = z.object({
  items: z.array(z.object({ memberId: idSchema, name: z.string(), memberNumber: z.string(), reason: z.enum(['edited', 'guardian']) })),
  hiddenCount: z.number().int(),
});
export type ImportRollbackBlockersResponse = z.infer<typeof importRollbackBlockersResponseSchema>;

export const importResultResponseSchema = z.object({
  runId: idSchema,
  mode: z.enum(IMPORT_MODES),
  state: importRunStateSchema,
  fileName: z.string(),
  counts: z.object({ created: z.number().int(), updated: z.number().int(), skipped: z.number().int() }),
  committedAt: isoDateTimeSchema.nullable(),
  rollback: importRollbackSchema,
  batch: z.object({ id: idSchema, createdAt: isoDateTimeSchema, pdfAvailable: z.boolean() }).nullable(),
});
export type ImportResultResponse = z.infer<typeof importResultResponseSchema>;

export const importHistoryResponseSchema = z.object({
  items: z.array(
    z.object({
      id: idSchema,
      mode: z.enum(IMPORT_MODES),
      fileName: z.string(),
      state: importRunStateSchema,
      createdAt: isoDateTimeSchema,
      createdBy: z.string().nullable(),
      committedAt: isoDateTimeSchema.nullable(),
      counts: z.object({ created: z.number().int(), updated: z.number().int() }),
      rollback: importRollbackSchema,
    }),
  ),
});
export type ImportHistoryResponse = z.infer<typeof importHistoryResponseSchema>;

