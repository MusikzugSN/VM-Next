import * as z from 'zod';
import { idSchema } from '../common/ids.schema';
import { voiceRefSchema } from '../common/voice.schema';
import { printLayoutSchema } from './march.schema';
import { printQuerySchema } from './print-plan.schema';
import { paperFormatSchema, printModeSchema } from './print-rules.schema';

export const PRINT_MAX_PAGES = 500;
export const BROWSER_PRINT_PAGE_LIMIT = 5;
export const PRINT_JOB_TTL_SECONDS = 30 * 60;
export const PRINT_DOCUMENT_MAX_BYTES = 200 * 1024 * 1024;

export const PRINT_SIDES_HEADER = 'VMWeb-Print-Sides';
export const PRINT_MEDIA_HEADER = 'VMWeb-Print-Media';
export const printSidesSchema = z.enum(['one-sided', 'two-sided-long-edge', 'two-sided-short-edge']);
export type PrintSides = z.infer<typeof printSidesSchema>;
export const printMediaSchema = z.enum(['A4', 'A3']);
export type PrintMedia = z.infer<typeof printMediaSchema>;

export const printJobBodySchema = printQuerySchema;
export type PrintJobBody = z.infer<typeof printJobBodySchema>;

export const printTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

const printJobDocumentBase = {
  index: z.number().int().min(0),
  pages: z.number().int().min(1),
  mode: printModeSchema,
  paper: paperFormatSchema,
  copies: z.number().int().min(1),
};

export const printJobPieceSchema = z.object({
  ...printJobDocumentBase,
  kind: z.literal('piece'),
  scoreId: idSchema,
  number: z.string().nullable(),
  title: z.string(),
  voice: voiceRefSchema,
});
export type PrintJobPiece = z.infer<typeof printJobPieceSchema>;

export const printJobMarchBlockSchema = z.object({
  ...printJobDocumentBase,
  kind: z.literal('march-block'),
  block: z.number().int().min(1),
  firstSheet: z.number().int().min(1),
  lastSheet: z.number().int().min(1),
  cards: z.number().int().min(1),
});
export type PrintJobMarchBlock = z.infer<typeof printJobMarchBlockSchema>;

export const printJobDocumentSchema = z.discriminatedUnion('kind', [printJobPieceSchema, printJobMarchBlockSchema]);
export type PrintJobDocument = z.infer<typeof printJobDocumentSchema>;

export const printJobResponseSchema = z.object({
  token: printTokenSchema,
  layout: printLayoutSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  documents: z.array(printJobDocumentSchema).min(1),
});
export type PrintJobResponse = z.infer<typeof printJobResponseSchema>;

export const printJobTokenParamsSchema = z.object({ token: printTokenSchema });

export const printJobDocumentParamsSchema = z.object({
  token: printTokenSchema,
  index: z.coerce.number().int().min(0).max(PRINT_MAX_PAGES),
});
export type PrintJobDocumentParams = z.infer<typeof printJobDocumentParamsSchema>;
