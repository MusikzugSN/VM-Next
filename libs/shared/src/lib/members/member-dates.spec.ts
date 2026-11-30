import { addDays, addMonths, ageOn, earliestExitDate, isMinorOn } from './member-dates';

describe('member dates', () => {
  it('adds days and months across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
  });

  it('counts the age in full years', () => {
    expect(ageOn('2008-12-01', '2026-11-30')).toBe(17);
    expect(ageOn('2008-11-30', '2026-11-30')).toBe(18);
    expect(isMinorOn('2008-12-01', '2026-11-30')).toBe(true);
    expect(isMinorOn(null, '2026-11-30')).toBe(false);
  });
});

describe('earliestExitDate (V-6)', () => {
  it('ends six weeks after notice at the end of the quarter', () => {
    const notice = { amount: 6, unit: 'weeks', until: 'quarter-end' } as const;
    expect(earliestExitDate('2026-11-19', notice)).toBe('2026-12-31');
    expect(earliestExitDate('2026-11-20', notice)).toBe('2027-03-31');
    expect(earliestExitDate('2026-02-01', notice)).toBe('2026-03-31');
  });

  it('supports months and the other period ends', () => {
    expect(
      earliestExitDate('2026-01-31', {
        amount: 1,
        unit: 'months',
        until: 'month-end',
      }),
    ).toBe('2026-02-28');
    expect(
      earliestExitDate('2026-05-10', {
        amount: 3,
        unit: 'months',
        until: 'half-year-end',
      }),
    ).toBe('2026-12-31');
    expect(
      earliestExitDate('2026-05-10', {
        amount: 3,
        unit: 'months',
        until: 'year-end',
      }),
    ).toBe('2026-12-31');
    expect(
      earliestExitDate('2026-05-10', {
        amount: 2,
        unit: 'weeks',
        until: 'any-day',
      }),
    ).toBe('2026-05-24');
    expect(
      earliestExitDate('2026-05-10', {
        amount: 0,
        unit: 'weeks',
        until: 'any-day',
      }),
    ).toBe('2026-05-10');
  });
});
