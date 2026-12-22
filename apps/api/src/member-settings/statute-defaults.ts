import { EXITED_STATUS_KEY, type StatuteContent } from '@vm-web/shared';

const model = (key: string, name: string, extra: Partial<StatuteContent['models'][number]> = {}) => ({
  key,
  name,
  annualFeeCents: null,
  feeIsMinimum: false,
  dueOn: '01-01',
  group: null,
  untilAge: null,
  successorKey: null,
  ...extra,
});

export const DEFAULT_STATUTE_CONTENT: StatuteContent = {
  models: [
    model('active', 'Aktiv'),
    model('passive', 'Passiv'),
    model('youth', 'Jugend', { untilAge: 18, successorKey: 'active' }),
    model('family', 'Familie', { group: { maxAdults: 2, maxChildren: 3 }, successorKey: 'active' }),
    model('supporting', 'Fördernd', { feeIsMinimum: true }),
    model('honorary', 'Ehrenmitglied', { annualFeeCents: 0, dueOn: null }),
  ],
  ageLimits: { childUntil: 18, trainingUntil: 25, referenceDate: '01-01', trainingProofMonths: 12 },
  statuses: [
    { key: 'active', name: 'Aktiv', countsAsActive: true, canVote: true },
    { key: 'passive', name: 'Passiv', countsAsActive: false, canVote: true },
    { key: EXITED_STATUS_KEY, name: 'Ausgetreten', countsAsActive: false, canVote: false },
  ],
  notice: { amount: 6, unit: 'weeks', until: 'quarter-end' },
  exitReasons: [
    { key: 'resignation', name: 'Austritt', requiresNotice: true },
    { key: 'relocation', name: 'Umzug', requiresNotice: true },
    { key: 'time', name: 'Zeitgründe', requiresNotice: true },
    { key: 'deceased', name: 'Verstorben', requiresNotice: false },
    { key: 'expulsion', name: 'Ausschluss', requiresNotice: false },
  ],
  voting: { minAge: 16 },
  federation: { name: null, automaticMembership: false, reportedFields: ['name', 'birthDate', 'entryDate', 'status'], ageGroups: [18, 27, 40, 60] },
  links: { statuteUrl: null, feeRulesUrl: null },
};
