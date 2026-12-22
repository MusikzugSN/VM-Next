import { periodRange, periodsSince } from './periods';

describe('periodRange', () => {
  it('covers a year, a month and ignores anything else', () => {
    expect(periodRange('2026')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(periodRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodRange('2026-13')).toEqual({});
    expect(periodRange(undefined)).toEqual({});
  });
});

describe('periodsSince', () => {
  it('lists the months from the first account to today, newest first', () => {
    const periods = periodsSince('2025-11-15', '2026-02-03');
    expect(periods.map(({ year, months }) => [year, months.map((month) => month.id)])).toEqual([
      [2026, ['2026-02', '2026-01']],
      [2025, ['2025-12', '2025-11']],
    ]);
  });
});
