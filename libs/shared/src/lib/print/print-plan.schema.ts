import * as z from 'zod';
import { idSchema, queryArray, refSchema } from '../common/ids.schema';
import { voiceRefSchema } from '../common/voice.schema';
import { substituteModeSchema } from '../me/downloads.schema';
import { marchSummarySchema, printLayoutSchema } from './march.schema';
import { paperFormatSchema, printModeSchema, printRulesSchema } from './print-rules.schema';

export const MAX_PRINT_VOICES = 20;
export const MAX_PRINT_COPIES = 20;

export const printVoiceSetSchema = z.enum(['chosen', 'lineup']);
export type PrintVoiceSet = z.infer<typeof printVoiceSetSchema>;

const copiesEntrySchema = z
  .string()
  .regex(/^[0-9a-f-]{36}:\d{1,2}$/i)
  .transform((entry) => {
    const [voiceId, copies] = entry.split(':');
    return { voiceId, copies: Number(copies) };
  })
  .pipe(
    z.object({
      voiceId: idSchema,
      copies: z.number().int().min(0).max(MAX_PRINT_COPIES),
    }),
  );

export function copiesParam(voiceId: string, copies: number): string {
  return `${voiceId}:${copies}`;
}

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
    voiceSet: printVoiceSetSchema.default('chosen'),
    ensembleId: idSchema.optional(),
    copies: queryArray(copiesEntrySchema, 300),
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
  lineup: z
    .object({
      ensemble: refSchema,
      voices: z.array(z.object({ voice: voiceRefSchema, copies: z.number().int() })),
    })
    .nullable(),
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
      copies: z.number().int(),
    }),
  ),
  missing: z.array(z.object({ scoreId: idSchema, number: z.string().nullable(), title: z.string(), voice: voiceRefSchema })),
});
export type PrintPlanResponse = z.infer<typeof printPlanResponseSchema>;

export const printSetupEnsemblesResponseSchema = z.object({ items: z.array(refSchema) });
export type PrintSetupEnsemblesResponse = z.infer<typeof printSetupEnsemblesResponseSchema>;
