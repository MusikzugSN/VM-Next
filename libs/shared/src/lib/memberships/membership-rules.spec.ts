import { limitBreaches, nextReferenceDay, occupancyOf, outgrowsModel, proofApplies, referenceDayFor, roleOn, suggestedProofUntil, yearEndActiveFrom } from './membership-rules';

const limits = { childUntil: 18, trainingUntil: 25 };

describe('reference day (V-10)', () => {
  it('uses the last and the next occurrence of the reference date', () => {
    expect(referenceDayFor('2026-12-01', '01-01')).toBe('2026-01-01');
    expect(referenceDayFor('2027-01-01', '01-01')).toBe('2027-01-01');
    expect(nextReferenceDay('2026-12-01', '01-01')).toBe('2027-01-01');
    expect(nextReferenceDay('2027-01-01', '01-01')).toBe('2028-01-01');
    expect(referenceDayFor('2026-12-01', '09-01')).toBe('2026-09-01');
    expect(nextReferenceDay('2027-02-01', '02-29')).toBe('2027-02-28');
    expect(nextReferenceDay('2027-03-01', '02-29')).toBe('2028-02-29');
    expect(referenceDayFor('2027-03-01', '02-29')).toBe('2027-02-28');
  });
});

describe('proofApplies (V-12)', () => {
  it('matters between childUntil and trainingUntil, with a proof or without birth date', () => {
    const on = (birthDate: string | null, proof: { provedOn: string; until: string } | null = null) => proofApplies(birthDate, '2027-01-01', limits, proof);
    expect([on('2009-01-02'), on('2009-01-01'), on('2002-01-02'), on('2002-01-01'), on(null)]).toEqual([false, true, true, false, true]);
    expect(on('1970-01-01', { provedOn: '2020-01-01', until: '2020-12-31' })).toBe(true);
  });
});

describe('roleOn (V-10, V-12)', () => {
  it('counts someone who turns 18 exactly on the reference day as adult', () => {
    expect(roleOn('2009-01-01', '2027-01-01', limits, null)).toBe('adult');
    expect(roleOn('2009-01-02', '2027-01-01', limits, null)).toBe('child');
  });

  it('counts persons without birth date as adults', () => {
    expect(roleOn(null, '2027-01-01', limits, null)).toBe('adult');
  });

  it('counts persons in training as child until trainingUntil with a valid proof', () => {
    const proof = { provedOn: '2026-01-15', until: '2027-01-14' };
    expect(roleOn('2005-06-01', '2027-01-01', limits, proof)).toBe('training');
    expect(roleOn('2005-06-01', '2027-01-01', limits, null)).toBe('adult');
    expect(roleOn('2002-01-01', '2027-01-01', limits, proof)).toBe('adult');
  });

  it('keeps a proof that expires on the reference day and drops one that expired the day before', () => {
    expect(roleOn('2005-06-01', '2027-01-01', limits, { provedOn: '2026-01-02', until: '2027-01-01' })).toBe('training');
    expect(roleOn('2005-06-01', '2027-01-01', limits, { provedOn: '2026-01-01', until: '2026-12-31' })).toBe('adult');
    expect(roleOn('2005-06-01', '2027-01-01', limits, { provedOn: '2027-01-02', until: '2028-01-01' })).toBe('adult');
  });
});

describe('limits', () => {
  const family = { group: { maxAdults: 2, maxChildren: 3 } };

  it('counts training as children and compares with the group limits', () => {
    expect(occupancyOf(['adult', 'adult', 'child', 'training'])).toEqual({ adults: 2, children: 2 });
    expect(limitBreaches(family, { adults: 2, children: 3 })).toEqual([]);
    expect(limitBreaches(family, { adults: 3, children: 4 })).toEqual(['adults', 'children']);
  });

  it('allows exactly one person in a single model', () => {
    expect(limitBreaches({ group: null }, { adults: 1, children: 0 })).toEqual([]);
    expect(limitBreaches({ group: null }, { adults: 1, children: 1 })).toEqual(['persons']);
  });

  it('detects persons who outgrow a model on the reference day', () => {
    expect(outgrowsModel({ untilAge: 18 }, '2009-01-01', '2027-01-01')).toBe(true);
    expect(outgrowsModel({ untilAge: 18 }, '2009-01-02', '2027-01-01')).toBe(false);
    expect(outgrowsModel({ untilAge: null }, '1950-01-01', '2027-01-01')).toBe(false);
  });
});

describe('dates for checks', () => {
  it('suggests the proof end from the proof date and the months of the statute', () => {
    expect(suggestedProofUntil('2026-12-01', 12)).toBe('2027-11-30');
  });

  it('activates the year-end tab from the configured date before the next reference day', () => {
    expect(yearEndActiveFrom('2026-12-01', '01-01', '10-01')).toBe('2026-10-01');
    expect(yearEndActiveFrom('2026-03-01', '01-01', '10-01')).toBe('2026-10-01');
    expect(yearEndActiveFrom('2027-03-01', '07-01', '04-01')).toBe('2027-04-01');
  });
});
