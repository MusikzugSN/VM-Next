import * as z from "zod";
import { ensembleOptionSchema } from "../common/ensemble-options.schema";
import {
  idSchema,
  isoDateSchema,
  queryBoolean,
  refSchema,
} from "../common/ids.schema";
import { cursorQuerySchema, pageSchema } from "../common/pagination.schema";
import { statuteKeySchema } from "../member-settings/statute.schema";
import { MEMBER_LIMITS, statusRefSchema } from "./member-data.schema";

export const MEMBER_SORTS = ["name", "number"] as const;
export const MEMBER_HINTS = [
  "missing-required",
  "qualification-expiring",
  "qualification-expired",
] as const;
export const MEMBER_FILTER_HINTS = [...MEMBER_HINTS, "open-consents"] as const;
export type MemberFilterHint = (typeof MEMBER_FILTER_HINTS)[number];
export type MemberHint = (typeof MEMBER_HINTS)[number];

export const memberListQuerySchema = cursorQuerySchema.extend({
  q: z.string().trim().max(MEMBER_LIMITS.search).optional(),
  ensembleId: idSchema.optional(),
  status: statuteKeySchema.optional(),
  modelId: statuteKeySchema.optional(),
  hint: z.enum(MEMBER_FILTER_HINTS).optional(),
  showExited: queryBoolean.optional(),
  sort: z.enum(MEMBER_SORTS).default("name"),
});
export type MemberListQuery = z.infer<typeof memberListQuerySchema>;

export const memberRowSchema = z.object({
  id: idSchema,
  memberNumber: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  age: z.number().int().nullable(),
  entryDate: isoDateSchema.nullable(),
  status: statusRefSchema.nullable(),
  model: statusRefSchema.nullable(),
  ensembles: z.array(refSchema),
  hints: z.array(z.enum(MEMBER_HINTS)),
});
export type MemberRow = z.infer<typeof memberRowSchema>;

export const memberListResponseSchema = pageSchema(memberRowSchema);

export const memberListIdsQuerySchema = memberListQuerySchema.omit({
  cursor: true,
  limit: true,
});
export type MemberListIdsQuery = z.infer<typeof memberListIdsQuerySchema>;

export const MEMBER_LIST_IDS_LIMIT = 500;

export const memberListIdsResponseSchema = z.object({
  ids: z.array(idSchema).max(MEMBER_LIST_IDS_LIMIT),
  total: z.number().int().min(0),
});
export type MemberListIdsResponse = z.infer<typeof memberListIdsResponseSchema>;
export type MemberListResponse = z.infer<typeof memberListResponseSchema>;

export const memberFilterOptionsResponseSchema = z.object({
  ensembles: z.array(ensembleOptionSchema),
  statuses: z.array(statusRefSchema),
  models: z.array(statusRefSchema),
});
export type MemberFilterOptionsResponse = z.infer<
  typeof memberFilterOptionsResponseSchema
>;
