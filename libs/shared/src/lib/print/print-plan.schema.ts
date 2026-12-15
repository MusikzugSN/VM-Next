import * as z from 'zod';
import { idSchema, queryArray, refSchema } from '../common/ids.schema';
import { voiceRefSchema } from '../common/voice.schema';
import { substituteModeSchema } from '../me/downloads.schema';
import { marchSummarySchema, printLayoutSchema } from './march.schema';
import { paperFormatSchema, printModeSchema, printRulesSchema } from './print-rules.schema';

export const MAX_PRINT_VOICES = 20;

export const printQuerySchema = z
  .object({
    scope: z.enum(['score', 'folder', 'event', 'selection']),
    scoreId: idSchema.optional(),
    folderId: idSchema.optional(),
    eventId: idSchema.optional(),
    scoreIds: queryArray(idSchema, 200),
    voiceId: queryArray(idSchema, MAX_PRINT_VOICES),
    substitutes: substituteModeSchema.default('fallback'),
    layout: printLayoutSchema.default('standard'),
  })
  .superRefine((q, ctx) => {
    const required = { score: 'scoreId', folder: 'folderId', event: 'eventId', selection: 'scoreIds' } as const;
    const key = required[q.scope];
    const value = q[key];
    if (value === undefined || (Array.isArray(value) && value.length === 0)) {
      ctx.addIssue({ code: 'custom', path: [key], message: 'required-for-scope' });
    }
  });
export type PrintQuery = z.infer<typeof printQuerySchema>;

export const printPlanResponseSchema = z.object({
  totalPages: z.number().int(),
  pageLimit: z.number().int(),
  route: z.enum(['browser', 'print-service']),
  layout: printLayoutSchema,
  march: marchSummarySchema.nullable(),
  rules: z.object({ source: refSchema.nullable(), items: printRulesSchema }),
  canEditSetup: z.boolean(),
  setupEnsembleId: idSchema.nullable(),
  documents: z.array(
    z.object({
      scoreId: idSchema,
      number: z.string().nullable(),
      title: z.string(),
      voice: voiceRefSchema,
      kind: z.enum(['own', 'substitute']),
      pages: z.number().int(),
      mode: printModeSchema,
      paper: paperFormatSchema,
      sheets: z.number().int(),
      cards: z.number().int(),
    }),
  ),
  missing: z.array(z.object({ scoreId: idSchema, number: z.string().nullable(), title: z.string(), voice: voiceRefSchema })),
});
export type PrintPlanResponse = z.infer<typeof printPlanResponseSchema>;

export const printSetupEnsemblesResponseSchema = z.object({ items: z.array(refSchema) });
export type PrintSetupEnsemblesResponse = z.infer<typeof printSetupEnsemblesResponseSchema>;
