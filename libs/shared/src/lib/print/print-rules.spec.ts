import { DEFAULT_PRINT_RULES, printModeFor, printRuleFor, printRuleSchema, printRulesSchema } from './print-rules.schema';

describe('print rules (D-6)', () => {
  it('picks the rule for a page count', () => {
    const rules = [
      { fromPages: 1, mode: 'simplex' as const, paper: 'a4' as const },
      { fromPages: 2, mode: 'duplex' as const, paper: 'a4' as const },
      { fromPages: 6, mode: 'simplex' as const, paper: 'a4' as const },
    ];
    expect([1, 2, 5, 6, 40].map((pages) => printModeFor(pages, rules))).toEqual(['simplex', 'duplex', 'duplex', 'simplex', 'simplex']);
    expect(printModeFor(1, DEFAULT_PRINT_RULES)).toBe('simplex');
    expect(printModeFor(3, DEFAULT_PRINT_RULES)).toBe('duplex');
  });

  it('accepts only complete, ascending rule sets', () => {
    expect(printRulesSchema.safeParse(DEFAULT_PRINT_RULES).success).toBe(true);
    expect(printRulesSchema.safeParse([{ fromPages: 2, mode: 'duplex' }]).success).toBe(false);
    expect(printRulesSchema.safeParse([{ fromPages: 1, mode: 'duplex' }, { fromPages: 1, mode: 'simplex' }]).success).toBe(false);
    expect(printRulesSchema.safeParse([]).success).toBe(false);
  });

  it('carries the paper format of a rule, A4 unless set (D-1, D-6)', () => {
    expect(printRuleSchema.parse({ fromPages: 1, mode: 'duplex' }).paper).toBe('a4');
    expect(printRuleSchema.parse({ fromPages: 1, mode: 'duplex', paper: 'a3' }).paper).toBe('a3');
    expect(printRuleSchema.safeParse({ fromPages: 1, mode: 'duplex', paper: 'letter' }).success).toBe(false);
    const rules = printRulesSchema.parse([
      { fromPages: 1, mode: 'simplex' },
      { fromPages: 8, mode: 'duplex', paper: 'a3' },
    ]);
    expect(printRuleFor(3, rules)).toEqual({ mode: 'simplex', paper: 'a4' });
    expect(printRuleFor(12, rules)).toEqual({ mode: 'duplex', paper: 'a3' });
    expect(printRuleFor(2, DEFAULT_PRINT_RULES)).toEqual({ mode: 'duplex', paper: 'a4' });
  });
});
