import * as z from 'zod';

export const printLayoutSchema = z.enum(['standard', 'march']);
export type PrintLayout = z.infer<typeof printLayoutSchema>;

export const MARCH_CARD_MM = { width: 175, height: 125 } as const;
export const MARCH_INSET_MM = 3;
export const MARCH_BLOCK_SHEETS = 10;
export const MARCH_CROP_MARK_MM = { offset: 2, length: 5 } as const;
export const A4_MM = { width: 210, height: 297 } as const;

export function mmToPt(mm: number): number {
  return (mm / 25.4) * 72;
}

export const marchSummarySchema = z.object({
  cards: z.number().int().min(0),
  sheets: z.number().int().min(0),
  blocks: z.number().int().min(0),
  duplex: z.boolean(),
  card: z.object({ widthMm: z.number(), heightMm: z.number() }),
});
export type MarchSummary = z.infer<typeof marchSummarySchema>;
