import { VersionResolver } from './versions';

const v = (validFrom: string) => ({ validFrom });

describe('VersionResolver (V-46)', () => {
  const a = v('2019-01-01');
  const b = v('2024-01-01');
  const c = v('2027-01-01');
  const resolver = new VersionResolver([c, a, b]);

  it('finds the version valid at a date, including its first day', () => {
    expect(resolver.at('2023-12-31')).toBe(a);
    expect(resolver.at('2024-01-01')).toBe(b);
    expect(resolver.at('2030-06-01')).toBe(c);
  });

  it('has no version before the first one, unless the earliest is asked for', () => {
    expect(resolver.at('2018-12-31')).toBeUndefined();
    expect(resolver.atOrEarliest('2018-12-31')).toBe(a);
    expect(new VersionResolver([]).atOrEarliest('2026-01-01')).toBeUndefined();
  });

  it('finds the predecessor of a version', () => {
    expect(resolver.before('2027-01-01')).toBe(b);
    expect(resolver.before('2019-01-01')).toBeUndefined();
  });

  it('marks versions as planned, current or superseded relative to today', () => {
    const today = '2026-11-30';
    expect(resolver.stateOf(a, today)).toBe('superseded');
    expect(resolver.stateOf(b, today)).toBe('current');
    expect(resolver.stateOf(c, today)).toBe('planned');
    expect(resolver.stateOf(c, '2027-01-01')).toBe('current');
  });
});
