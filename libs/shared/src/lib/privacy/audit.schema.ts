import * as z from 'zod';
import { idSchema, isoDateSchema, isoDateTimeSchema } from '../common/ids.schema';
import { cursorQuerySchema, pageSchema } from '../common/pagination.schema';

export const AUDIT_KINDS = ['read', 'change', 'export', 'mail'] as const;

export const auditQuerySchema = cursorQuerySchema.extend({
  memberId: idSchema.optional(),
  userId: idSchema.optional(),
  kind: z.enum(AUDIT_KINDS).optional(),
  reads: z.enum(['exclude', 'include']).default('exclude'),
  from: isoDateSchema.optional(),
  to: isoDateSchema.optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const auditEntrySchema = z.object({
  id: idSchema,
  at: isoDateTimeSchema,
  kind: z.enum(AUDIT_KINDS),
  user: z.object({ id: idSchema.nullable(), name: z.string() }),
  member: z.object({ id: idSchema, name: z.string().nullable() }).nullable(),
  block: z.string(),
  field: z.string().nullable(),
  oldValue: z.string().nullable(),
  newValue: z.string().nullable(),
  validFrom: isoDateSchema.nullable(),
  reads: z.object({ count: z.number().int().min(1), blocks: z.array(z.string()), from: isoDateTimeSchema, to: isoDateTimeSchema }).nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

const namesSchema = z.record(z.string(), z.string());

export const auditLabelsSchema = z.object({ statuses: namesSchema, exitReasons: namesSchema, models: namesSchema, honors: namesSchema, qualifications: namesSchema, consents: namesSchema });
export type AuditLabels = z.infer<typeof auditLabelsSchema>;

export const auditListResponseSchema = pageSchema(auditEntrySchema).extend({ labels: auditLabelsSchema });
export type AuditListResponse = z.infer<typeof auditListResponseSchema>;

export const auditFilterOptionsResponseSchema = z.object({ users: z.array(z.object({ id: idSchema, name: z.string() })), retentionMonths: z.number().int() });
export type AuditFilterOptionsResponse = z.infer<typeof auditFilterOptionsResponseSchema>;
