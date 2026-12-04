import type { StatuteContent } from '@vm-web/shared';

export const STATUTE_FIXTURE: StatuteContent = {
  models: [
    { key: 'active', name: 'Aktiv', annualFeeCents: 6000, feeIsMinimum: false, dueOn: '01-01', group: null, untilAge: null, successorKey: null },
    { key: 'family', name: 'Familie', annualFeeCents: 9600, feeIsMinimum: false, dueOn: '01-01', group: { maxAdults: 2, maxChildren: 3 }, untilAge: null, successorKey: null },
  ],
  ageLimits: { childUntil: 18, trainingUntil: 25, referenceDate: '01-01', trainingProofMonths: 12 },
  statuses: [
    { key: 'active', name: 'Aktiv', countsAsActive: true, canVote: true },
    { key: 'passive', name: 'Passiv', countsAsActive: false, canVote: true },
    { key: 'exited', name: 'Ausgetreten', countsAsActive: false, canVote: false },
  ],
  notice: { amount: 6, unit: 'weeks', until: 'quarter-end' },
  exitReasons: [{ key: 'move', name: 'Umzug' }],
  voting: { minAge: 16 },
  federation: { name: 'Blasmusikverband', automaticMembership: true, reportedFields: ['name', 'birthDate', 'entryDate', 'status'], ageGroups: [18, 27, 40, 60] },
  links: { statuteUrl: null, feeRulesUrl: null },
};
