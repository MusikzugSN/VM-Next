import { startOfDayIn, todayIn } from './today';

describe('time zone days', () => {
  it('knows the calendar day in a zone', () => {
    expect(todayIn('Europe/Berlin', new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
  });

  it('starts the day at local midnight, also across daylight saving time', () => {
    expect(startOfDayIn('2026-12-02', 'Europe/Berlin').toISOString()).toBe('2026-12-01T23:00:00.000Z');
    expect(startOfDayIn('2026-07-02', 'Europe/Berlin').toISOString()).toBe('2026-07-01T22:00:00.000Z');
    expect(startOfDayIn('2026-03-29', 'Europe/Berlin').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(startOfDayIn('2026-12-02', 'UTC').toISOString()).toBe('2026-12-02T00:00:00.000Z');
  });
});
