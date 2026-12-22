import { monthDaySchema, statuteContentSchema, type StatuteContent } from './statute.schema';

const valid: StatuteContent = {
  models: [{ key: 'active', name: 'Aktiv', annualFeeCents: 6000, feeIsMinimum: false, dueOn: '01-01', group: null, untilAge: null, successorKey: null }],
  ageLimits: { childUntil: 18, trainingUntil: 25, referenceDate: '01-01', trainingProofMonths: 12 },
  statuses: [
    { key: 'active', name: 'Aktiv', countsAsActive: true, canVote: true },
    { key: 'exited', name: 'Ausgetreten', countsAsActive: false, canVote: false },
  ],
  notice: { amount: 6, unit: 'weeks', until: 'quarter-end' },
  exitReasons: [{ key: 'move', name: 'Umzug' }],
  voting: { minAge: 16 },
  federation: { name: 'Blasmusikverband', automaticMembership: true, reportedFields: ['name', 'birthDate'], ageGroups: [18, 27] },
  links: { statuteUrl: 'https://example.org/satzung.pdf', feeRulesUrl: null },
};

const paths = (content: unknown) => statuteContentSchema.safeParse(content).error?.issues.map((i) => i.path.join('/')) ?? [];

describe('statuteContentSchema (V-5, V-6, V-7, V-10, V-46, V-49)', () => {
  it('accepts valid content', () => {
    expect(paths(valid)).toEqual([]);
  });

  it('rejects duplicate keys within a list', () => {
    expect(paths({ ...valid, models: [valid.models[0], { ...valid.models[0], name: 'Zweites' }] })).toEqual(['models/1/key']);
  });

  it('requires the status for exited members', () => {
    expect(paths({ ...valid, statuses: [valid.statuses[0]] })).toEqual(['statuses']);
  });

  it('requires the training age to be at least the child age', () => {
    expect(paths({ ...valid, ageLimits: { ...valid.ageLimits, trainingUntil: 17 } })).toEqual(['ageLimits/trainingUntil']);
  });

  it('rejects duplicate federation fields and non-http links', () => {
    expect(paths({ ...valid, federation: { ...valid.federation, reportedFields: ['name', 'name'] } })).toEqual(['federation/reportedFields']);
    expect(paths({ ...valid, links: { statuteUrl: 'javascript:alert(1)', feeRulesUrl: null } })).toEqual(['links/statuteUrl']);
  });

  it('rejects negative fees and empty group limits', () => {
    expect(paths({ ...valid, models: [{ ...valid.models[0], annualFeeCents: -1 }] })).toEqual(['models/0/annualFeeCents']);
    expect(paths({ ...valid, models: [{ ...valid.models[0], group: { maxAdults: 0, maxChildren: 2 } }] })).toEqual(['models/0/group/maxAdults']);
  });
});

describe('monthDaySchema', () => {
  it.each([
    ['01-01', true],
    ['02-29', true],
    ['12-31', true],
    ['02-30', false],
    ['13-01', false],
    ['1-1', false],
  ])('%s → %s', (value, ok) => {
    expect(monthDaySchema.safeParse(value).success).toBe(ok);
  });
});
