import { ageGroupIndex, ageGroupsFrom, averageAge, dayInYear, isRoundAnniversary, isRoundBirthday, yearsReached } from './report-math';

describe('report math (V-35 to V-38)', () => {
  it('builds age groups from upper limits with an open last group', () => {
    const groups = ageGroupsFrom([18, 27]);
    expect(groups).toEqual([
      { min: 0, max: 18 },
      { min: 19, max: 27 },
      { min: 28, max: null },
    ]);
    expect([0, 18, 19, 27, 28, 99].map((age) => ageGroupIndex(groups, age))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(ageGroupsFrom([])).toEqual([{ min: 0, max: null }]);
  });

  it('knows round birthdays and anniversaries', () => {
    expect([9, 10, 18, 50, 65, 70, 75, 85].filter(isRoundBirthday)).toEqual([10, 50, 65, 70, 75, 85]);
    expect([5, 10, 15, 25, 30, 40].filter(isRoundAnniversary)).toEqual([10, 25, 30, 40]);
  });

  it('places 29 February on 28 February in other years', () => {
    expect(dayInYear('2000-02-29', 2027)).toBe('2027-02-28');
    expect(dayInYear('2000-02-29', 2028)).toBe('2028-02-29');
    expect(yearsReached('1976-05-09', 2026)).toBe(50);
    expect(yearsReached('1956-02-29', 2026)).toBe(70);
  });

  it('averages ages to one decimal', () => {
    expect(averageAge([10, 11, 11])).toBe(10.7);
    expect(averageAge([])).toBeNull();
  });
});
