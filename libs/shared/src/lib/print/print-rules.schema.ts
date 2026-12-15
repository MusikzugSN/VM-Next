import * as z from 'zod';
import { refSchema } from '../common/ids.schema';

export const printModeSchema = z.enum(['simplex', 'duplex']);
export type PrintMode = z.infer<typeof printModeSchema>;

export const paperFormatSchema = z.enum(['a4', 'a3']);
export type PaperFormat = z.infer<typeof paperFormatSchema>;

export const printRuleSchema = z.object({
  fromPages: z.number().int().min(1).max(500),
  mode: printModeSchema,
  paper: paperFormatSchema.default('a4'),
});
export type PrintRule = z.infer<typeof printRuleSchema>;

export const printRulesSchema = z
  .array(printRuleSchema)
  .min(1)
  .max(20)
  .superRefine((rules, ctx) => {
    if (rules[0] && rules[0].fromPages !== 1) ctx.addIssue({ code: 'custom', path: [0, 'fromPages'], message: 'must-start-at-1' });
    for (let i = 1; i < rules.length; i++) {
      if (rules[i].fromPages <= rules[i - 1].fromPages) ctx.addIssue({ code: 'custom', path: [i, 'fromPages'], message: 'must-ascend' });
    }
  });

export const DEFAULT_PRINT_RULES: readonly PrintRule[] = [
  { fromPages: 1, mode: 'simplex', paper: 'a4' },
  { fromPages: 2, mode: 'duplex', paper: 'a4' },
];

export interface AppliedPrintRule {
  mode: PrintMode;
  paper: PaperFormat;
}

export function printRuleFor(pages: number, rules: readonly PrintRule[]): AppliedPrintRule {
  let applied: AppliedPrintRule = { mode: rules[0]?.mode ?? 'duplex', paper: rules[0]?.paper ?? 'a4' };
  for (const rule of rules) if (pages >= rule.fromPages) applied = { mode: rule.mode, paper: rule.paper };
  return applied;
}

export function printModeFor(pages: number, rules: readonly PrintRule[]): PrintMode {
  return printRuleFor(pages, rules).mode;
}

export const ensemblePrintRulesResponseSchema = z.object({
  rules: printRulesSchema,
  own: z.boolean(),
  inheritedFrom: refSchema.nullable(),
});
export type EnsemblePrintRulesResponse = z.infer<typeof ensemblePrintRulesResponseSchema>;

export const setPrintRulesBodySchema = z.object({ rules: printRulesSchema });
export type SetPrintRulesBody = z.infer<typeof setPrintRulesBodySchema>;
