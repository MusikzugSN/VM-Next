import * as z from 'zod';
import { idSchema, isoDateTimeSchema, queryBoolean, refSchema, shortNameSchema } from '../common/ids.schema';
import { cursorQuerySchema, pageSchema } from '../common/pagination.schema';
import { voiceRefSchema } from '../common/voice.schema';

export const ensembleListQuerySchema = cursorQuerySchema.extend({
  includeArchived: queryBoolean.default(false),
});
export type EnsembleListQuery = z.infer<typeof ensembleListQuerySchema>;

export const ensembleListItemSchema = z.object({
  id: idSchema,
  name: z.string(),
  parentId: idSchema.nullable(),
  depth: z.number().int().min(0),
  isRoot: z.boolean(),
  archived: z.boolean(),
  isDefault: z.boolean(),
  memberCount: z.number().int(),
  lineupSize: z.number().int(),
});
export type EnsembleListItem = z.infer<typeof ensembleListItemSchema>;
export const ensembleListResponseSchema = pageSchema(ensembleListItemSchema);
export type EnsembleListResponse = z.infer<typeof ensembleListResponseSchema>;

export const ensembleDetailsResponseSchema = ensembleListItemSchema.extend({
  createdAt: isoDateTimeSchema,
  archivedAt: isoDateTimeSchema.nullable(),
});
export type EnsembleDetailsResponse = z.infer<typeof ensembleDetailsResponseSchema>;

export const MAX_LINEUP_COPIES = 20;
export const lineupCopiesSchema = z.number().int().min(1).max(MAX_LINEUP_COPIES);
export const lineupVoiceSchema = voiceRefSchema.extend({
  copies: lineupCopiesSchema,
});
export type LineupVoice = z.infer<typeof lineupVoiceSchema>;
export const ensembleLineupResponseSchema = z.object({
  voices: z.array(lineupVoiceSchema),
});
export type EnsembleLineupResponse = z.infer<typeof ensembleLineupResponseSchema>;

export const ensembleMembersQuerySchema = cursorQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
});
export const ensembleMemberSchema = z.object({
  userId: idSchema,
  name: z.string(),
  pictureUrl: z.url().nullable(),
  role: refSchema,
  voices: z.array(voiceRefSchema),
});
export type EnsembleMember = z.infer<typeof ensembleMemberSchema>;
export const ensembleMembersResponseSchema = pageSchema(ensembleMemberSchema);
export type EnsembleMembersResponse = z.infer<typeof ensembleMembersResponseSchema>;

export const createEnsembleBodySchema = z.object({
  name: shortNameSchema,
  parentId: idSchema,
  applyLineupTemplate: z.boolean().default(true),
});
export type CreateEnsembleBody = z.infer<typeof createEnsembleBodySchema>;

export const setParentBodySchema = z.object({ parentId: idSchema });
export type SetParentBody = z.infer<typeof setParentBodySchema>;

export const setLineupBodySchema = z.object({
  voices: z.array(z.object({ voiceId: idSchema, copies: lineupCopiesSchema })).max(300),
});
export type SetLineupBody = z.infer<typeof setLineupBodySchema>;

export const applyLineupTemplateResponseSchema = z.object({
  createdInstruments: z.number().int(),
  createdVoices: z.number().int(),
  lineupSize: z.number().int(),
});
export type ApplyLineupTemplateResponse = z.infer<typeof applyLineupTemplateResponseSchema>;
