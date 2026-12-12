import type { MembershipDetail, YearEndCase } from '@vm-web/shared';

export const MEMBERSHIP_ID = '01900000-0000-7000-8000-000000000101';
export const ANNA = '01900000-0000-7000-8000-000000000102';
export const TOM = '01900000-0000-7000-8000-000000000103';

const models = [
  { key: 'active', name: 'Aktiv', annualFeeCents: 6000, feeIsMinimum: false, isGroup: false, maxAdults: null, maxChildren: null },
  { key: 'family', name: 'Familie', annualFeeCents: 9600, feeIsMinimum: false, isGroup: true, maxAdults: 2, maxChildren: 3 },
];

export const tomCase: YearEndCase = {
  id: `limit-exceeded.${MEMBERSHIP_ID}.01900000-0000-7000-8000-000000000104.2027-01-01`,
  kind: 'limit-exceeded',
  current: false,
  referenceDay: '2027-01-01',
  membership: { id: MEMBERSHIP_ID, isGroup: true, names: ['Anna Becker', 'Tom Becker'], hiddenCount: 1 },
  person: { id: TOM, name: 'Tom Becker' },
  values: { adults: 3, maxAdults: 2, children: 0, maxChildren: 3, age: 18 },
  feeBeforeCents: 9600,
  feeAfterCents: null,
  actions: [
    { action: 'training-exception', modelKey: null, modelName: null, feeCents: null },
    { action: 'own-membership', modelKey: 'active', modelName: 'Aktiv', feeCents: 6000 },
  ],
};

export function familyMembership(canWrite = true): MembershipDetail {
  return {
    id: MEMBERSHIP_ID,
    model: models[1],
    modelSince: '2015-01-01',
    payer: { kind: 'member', id: ANNA, name: 'Anna Becker' },
    persons: [
      { visible: true, entryId: '01900000-0000-7000-8000-000000000105', memberId: ANNA, name: 'Anna Becker', age: 45, role: 'adult', nextRole: 'adult', nextAge: 45, status: { key: 'active', name: 'Aktiv' }, validFrom: '2015-01-01', validTo: null, isPayer: true, canWrite, trainingProofUntil: null },
      { visible: true, entryId: '01900000-0000-7000-8000-000000000104', memberId: TOM, name: 'Tom Becker', age: 17, role: 'child', nextRole: 'adult', nextAge: 18, status: { key: 'active', name: 'Aktiv' }, validFrom: '2016-09-01', validTo: null, isPayer: false, canWrite, trainingProofUntil: null },
      { visible: false, entryId: '01900000-0000-7000-8000-000000000106', validFrom: '2015-01-01', validTo: null },
    ],
    occupancy: { referenceDay: '2026-01-01', adults: 2, children: 1, maxAdults: 2, maxChildren: 3, breaches: [] },
    nextOccupancy: { referenceDay: '2027-01-01', adults: 3, children: 0, maxAdults: 2, maxChildren: 3, breaches: ['adults'] },
    limitOverride: null,
    ageLimits: { childUntil: 18, trainingUntil: 25, referenceDate: '01-01' },
    history: [{ date: '2016-09-01', kind: 'person-added', name: 'Tom Becker', model: null }, { date: '2015-01-01', kind: 'model-changed', name: null, model: 'Familie' }],
    hints: [tomCase],
    canWrite,
    today: '2026-12-01',
    models,
    payerOptions: [{ kind: 'member', id: ANNA, name: 'Anna Becker' }],
  };
}
