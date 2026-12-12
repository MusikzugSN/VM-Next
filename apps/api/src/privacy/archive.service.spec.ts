import { reducesOn } from './archive.service';

describe('reducesOn (V-23)', () => {
  it('counts the retention years from the last day of membership', () => {
    expect(reducesOn('2020-07-01', 10)).toBe('2030-06-30');
    expect(reducesOn('2021-01-01', 1)).toBe('2021-12-31');
    expect(reducesOn('2020-03-01', 4)).toBe('2024-02-29');
  });
});
