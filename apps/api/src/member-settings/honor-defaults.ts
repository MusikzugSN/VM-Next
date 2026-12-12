import type { HonorRule, HonorRulesContent } from '@vm-web/shared';

const yearsRule = (key: string, name: string, type: 'active-years' | 'member-years', years: number, awardedBy: HonorRule['awardedBy']): HonorRule => ({
  key,
  name,
  kind: 'mandatory',
  awardedBy,
  consentRequired: awardedBy === 'federation',
  reason: 'optional',
  combinator: 'all',
  conditions: [{ type, years }],
});

export const DEFAULT_HONOR_RULES: HonorRulesContent = {
  rules: [
    yearsRule('bronze', 'Bronzene Ehrennadel', 'active-years', 10, 'federation'),
    yearsRule('silver', 'Silberne Ehrennadel', 'active-years', 20, 'federation'),
    yearsRule('gold', 'Goldene Ehrennadel', 'active-years', 30, 'federation'),
    yearsRule('club-25', 'Vereinsehrung 25 Jahre', 'member-years', 25, 'club'),
    yearsRule('club-40', 'Vereinsehrung 40 Jahre', 'member-years', 40, 'club'),
  ],
};
