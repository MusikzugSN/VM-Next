import { addYears, conditionReachedOn, mergePeriods, ruleReachedOn, yearsReachedOn, type HonorFacts } from './honor-engine';

const facts = (extra: Partial<HonorFacts> = {}): HonorFacts => ({
  birthDate: '1990-05-05',
  activePeriods: [],
  memberPeriods: [],
  offices: [],
  qualifications: [],
  honors: [],
  ...extra,
});

describe('years without interruptions (V-18)', () => {
  it('reaches ten years exactly ten calendar years after a continuous start', () => {
    expect(yearsReachedOn([{ from: '2017-01-01', to: null }], 10)).toBe('2027-01-01');
    expect(yearsReachedOn([{ from: '2017-01-01', to: '2026-12-31' }], 10)).toBe('2027-01-01');
    expect(yearsReachedOn([{ from: '2017-01-01', to: '2026-12-30' }], 10)).toBeNull();
  });

  it('moves the date by the length of every interruption', () => {
    expect(yearsReachedOn([{ from: '2009-04-01', to: '2013-12-31' }, { from: '2015-01-01', to: null }], 10)).toBe('2020-03-31');
  });

  it('merges overlapping and adjacent periods', () => {
    expect(mergePeriods([{ from: '2015-01-01', to: '2016-12-31' }, { from: '2017-01-01', to: '2018-06-30' }, { from: '2018-01-01', to: null }])).toEqual([{ from: '2015-01-01', to: null }]);
  });

  it('adds years on 29 February to 28 February', () => {
    expect(addYears('2004-02-29', 1)).toBe('2005-02-28');
  });
});

describe('conditions with all or one (V-18)', () => {
  const offices = [
    { name: 'Vorsitz', from: '2000-01-01', to: '2009-12-31' },
    { name: 'Jugendleitung', from: '2010-01-01', to: '2014-12-31' },
  ];

  it('counts all offices or only named ones, case-insensitive', () => {
    expect(conditionReachedOn({ type: 'office-years', years: 15, offices: [] }, facts({ offices }))).toBe('2015-01-01');
    expect(conditionReachedOn({ type: 'office-years', years: 15, offices: ['vorsitz'] }, facts({ offices }))).toBeNull();
  });

  it('uses the latest date for all and the earliest for one', () => {
    const f = facts({ offices, honors: [{ ruleKey: 'pin', awardedOn: '2019-06-01' }] });
    const conditions = [
      { type: 'office-years' as const, years: 15, offices: [] },
      { type: 'honor' as const, ruleKey: 'pin' },
    ];
    expect(ruleReachedOn({ combinator: 'all', conditions }, f).reachedOn).toBe('2019-06-01');
    expect(ruleReachedOn({ combinator: 'any', conditions }, f).reachedOn).toBe('2015-01-01');
    expect(ruleReachedOn({ combinator: 'all', conditions: [...conditions, { type: 'qualification', typeId: '01900000-0000-7000-8000-000000000001' }] }, f).reachedOn).toBeNull();
  });

  it('reaches an age on the birthday and needs a birth date', () => {
    expect(conditionReachedOn({ type: 'age', years: 60 }, facts())).toBe('2050-05-05');
    expect(conditionReachedOn({ type: 'age', years: 60 }, facts({ birthDate: null }))).toBeNull();
  });

  it('takes the first acquisition of a qualification', () => {
    const typeId = '01900000-0000-7000-8000-000000000001';
    const f = facts({ qualifications: [{ typeId, acquiredOn: '2020-03-01' }, { typeId, acquiredOn: '2018-03-01' }] });
    expect(conditionReachedOn({ type: 'qualification', typeId }, f)).toBe('2018-03-01');
  });
});
