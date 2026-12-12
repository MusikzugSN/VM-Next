import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';

export const OFFICE_NAME_MAX = 100;

export const memberOfficesResponseSchema = z.object({
  items: z.array(z.object({ id: idSchema, name: z.string(), validFrom: isoDateSchema, validTo: isoDateSchema.nullable(), current: z.boolean() })),
  suggestions: z.array(z.string()),
  today: isoDateSchema,
});
export type MemberOfficesResponse = z.infer<typeof memberOfficesResponseSchema>;

export const addOfficeBodySchema = z
  .object({ name: z.string().trim().min(1).max(OFFICE_NAME_MAX), validFrom: isoDateSchema, validTo: isoDateSchema.nullable() })
  .refine((body) => body.validTo === null || body.validTo >= body.validFrom, { path: ['validTo'], message: 'before validFrom' });
export type AddOfficeBody = z.infer<typeof addOfficeBodySchema>;

export const endOfficeBodySchema = z.object({ validTo: isoDateSchema });
export type EndOfficeBody = z.infer<typeof endOfficeBodySchema>;

export const memberOfficeParamsSchema = z.object({ memberId: idSchema, officeId: idSchema });
export type MemberOfficeParams = z.infer<typeof memberOfficeParamsSchema>;
