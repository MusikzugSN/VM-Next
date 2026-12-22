import * as z from 'zod';

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';
export const PROBLEM_TYPE_PREFIX = 'urn:vm-web:problem:';

export const problemCodeSchema = z.enum([
  'validation-failed',
  'unauthenticated',
  'account-blocked',
  'csrf-invalid',
  'forbidden',
  'not-found',
  'folder-not-found',
  'event-not-found',
  'conflict',
  'name-taken',
  'in-use',
  'sheet-exists',
  'last-admin',
  'not-default-role',
  'upload-not-pending',
  'root-ensemble',
  'invalid-hierarchy',
  'unsupported-media-type',
  'payload-too-large',
  'print-too-large',
  'print-busy',
  'login-failed',
  'version-not-planned',
  'version-date-taken',
  'rule-version-order',
  'rule-overlap',
  'rules-invalid',
  'notice-period-violated',
  'already-exited',
  'guardian-required',
  'membership-limit-exceeded',
  'membership-overlap',
  'no-member-linked',
  'account-permission-missing',
  'idp-unavailable',
  'already-linked',
  'form-code-locked',
  'form-code-mismatch',
  'form-code-invalid',
  'privacy-notice-unavailable',
  'mail-not-configured',
  'mail-no-address',
  'rate-limited',
  'import-invalid-file',
  'import-busy',
  'import-not-ready',
  'import-rollback-blocked',
  'import-rollback-expired',
  'entry-posted',
  'entry-incomplete',
  'entry-already-reversed',
  'period-closed',
  'account-in-use',
  'closing-blocked',
  'audit-finished',
  'audit-incomplete',
  'internal-error',
]);
export type ProblemCode = z.infer<typeof problemCodeSchema>;

export const validationErrorSchema = z.object({
  path: z.string(),
  code: z.string(),
});
export type ValidationError = z.infer<typeof validationErrorSchema>;

export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  code: problemCodeSchema,
  errors: z.array(validationErrorSchema).optional(),
});
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
