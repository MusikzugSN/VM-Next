import * as z from 'zod';

export const RETENTION_LIMITS = { archiveYears: { min: 1, max: 30 }, auditMonths: { min: 1, max: 120 } } as const;
export const DEFAULT_RETENTION = { archiveYears: 10, auditMonths: 24, keepOffices: false, importRollbackDays: 7 } as const;

export const retentionSchema = z.object({
  archiveYears: z.number().int().min(RETENTION_LIMITS.archiveYears.min).max(RETENTION_LIMITS.archiveYears.max),
  auditMonths: z.number().int().min(RETENTION_LIMITS.auditMonths.min).max(RETENTION_LIMITS.auditMonths.max),
  keepOffices: z.boolean(),
  importRollbackDays: z.number().int().min(1).max(60).default(7),
});
export type Retention = z.infer<typeof retentionSchema>;
