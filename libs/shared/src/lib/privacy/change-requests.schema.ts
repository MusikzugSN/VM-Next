import * as z from 'zod';
import { APPLICATION_STATES } from '../join/join.schema';
import { idSchema, isoDateSchema, isoDateTimeSchema } from '../common/ids.schema';
import { MEMBER_LIMITS } from '../members/member-data.schema';

export const CHANGE_FIELDS = ['lastName', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city'] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];
export const CHANGE_STATES = ['open', 'scheduled', 'applied', 'rejected', 'withdrawn'] as const;
export const CHANGE_LIMITS = { message: 1000, reason: 500 } as const;

const text = (max: number) => z.string().trim().min(1).max(max).nullable();

export const changeValuesSchema = z
  .object({
    lastName: z.string().trim().min(1).max(MEMBER_LIMITS.name),
    email: z.email().max(MEMBER_LIMITS.email).nullable(),
    phone: text(MEMBER_LIMITS.phone),
    mobile: text(MEMBER_LIMITS.phone),
    street: text(MEMBER_LIMITS.street),
    postalCode: text(MEMBER_LIMITS.postalCode),
    city: text(MEMBER_LIMITS.city),
  })
  .partial();
export type ChangeValues = z.infer<typeof changeValuesSchema>;

export const changeRequestSchema = z.object({
  id: idSchema,
  member: z.object({ id: idSchema, name: z.string() }),
  changes: z.array(z.object({ field: z.enum(CHANGE_FIELDS), before: z.string().nullable(), after: z.string().nullable() })),
  validFrom: isoDateSchema,
  message: z.string().nullable(),
  state: z.enum(CHANGE_STATES),
  reason: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  decidedBy: z.string().nullable(),
  decidedAt: isoDateTimeSchema.nullable(),
  canWrite: z.boolean(),
});
export type ChangeRequest = z.infer<typeof changeRequestSchema>;

export const createChangeRequestBodySchema = z
  .object({ changes: changeValuesSchema, validFrom: isoDateSchema, message: z.string().trim().min(1).max(CHANGE_LIMITS.message).nullable() })
  .refine((body) => Object.keys(body.changes).length > 0, { path: ['changes'], message: 'nothing to change' });
export type CreateChangeRequestBody = z.infer<typeof createChangeRequestBodySchema>;

export const changeRequestListSchema = z.object({ items: z.array(changeRequestSchema) });
export type ChangeRequestList = z.infer<typeof changeRequestListSchema>;

export const changeRequestParamsSchema = z.object({ requestId: idSchema });
export type ChangeRequestParams = z.infer<typeof changeRequestParamsSchema>;

export const rejectChangeRequestBodySchema = z.object({ reason: z.string().trim().min(1).max(CHANGE_LIMITS.reason) });
export type RejectChangeRequestBody = z.infer<typeof rejectChangeRequestBodySchema>;

export const REQUEST_TYPES = ['all', 'application', 'change'] as const;
export const REQUEST_STATES = ['open', 'done'] as const;

export const requestsInboxQuerySchema = z.object({ type: z.enum(REQUEST_TYPES).default('all'), state: z.enum(REQUEST_STATES).default('open') });
export type RequestsInboxQuery = z.infer<typeof requestsInboxQuerySchema>;

export const requestsInboxResponseSchema = z.object({
  items: z.array(
    z.object({
      id: idSchema,
      type: z.enum(['application', 'change']),
      name: z.string(),
      memberId: idSchema.nullable(),
      fields: z.array(z.enum(CHANGE_FIELDS)),
      state: z.enum([...CHANGE_STATES, ...APPLICATION_STATES]),
      createdAt: isoDateTimeSchema,
      validFrom: isoDateSchema.nullable(),
      application: z.object({ modelName: z.string().nullable(), age: z.number().int() }).nullable(),
    }),
  ),
  counts: z.object({ open: z.number().int() }),
});
export type RequestsInboxResponse = z.infer<typeof requestsInboxResponseSchema>;
