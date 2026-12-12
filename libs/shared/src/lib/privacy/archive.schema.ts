import * as z from 'zod';
import { idSchema, isoDateSchema } from '../common/ids.schema';
import { statusRefSchema } from '../members/member-data.schema';

export const archiveQuerySchema = z.object({ reducesWithinDays: z.coerce.number().int().min(0).max(36500).optional() });
export type ArchiveQuery = z.infer<typeof archiveQuerySchema>;

export const archiveResponseSchema = z.object({
  items: z.array(
    z.object({
      id: idSchema,
      name: z.string(),
      entryDate: isoDateSchema.nullable(),
      exitDate: isoDateSchema,
      reason: statusRefSchema.nullable(),
      ensembles: z.array(z.string()),
      reducesOn: isoDateSchema,
      reducedOn: isoDateSchema.nullable(),
      canDelete: z.boolean(),
    }),
  ),
  archiveYears: z.number().int(),
  keepOffices: z.boolean(),
  today: isoDateSchema,
});
export type ArchiveResponse = z.infer<typeof archiveResponseSchema>;

export const archiveParamsSchema = z.object({ memberId: idSchema });
export type ArchiveParams = z.infer<typeof archiveParamsSchema>;
