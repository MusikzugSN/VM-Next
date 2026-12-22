import { entryProblems, euroInput, formatEuro, monthEnd, negativeSince, nextMonth, parseEuro, vatCents, type EntryDraft } from './accounting-math';

describe('euro amounts', () => {
  it.each([
    ['100', 10000],
    ['−1.820,50 €', -182050],
    ['-0,05', -5],
    ['12,5', 1250],
    ['1234567,89', 123456789],
    ['-0', 0],
  ])('reads %s', (text, cents) => expect(parseEuro(text)).toBe(cents));

  it.each(['', '1.23', '1,234', '12a', '1.2345,00', '--1'])('rejects %s', (text) => expect(parseEuro(text)).toBeNull());

  it('writes what it reads', () => {
    for (const cents of [0, 5, -5, 99999, -182050, 123456789]) expect(parseEuro(euroInput(cents))).toBe(cents);
    expect(formatEuro(-182050)).toBe('−1.820,50 €');
  });
});

describe('entryProblems', () => {
  const split = { amountCents: -7000, categoryId: 'c', sphere: 'business' as const };
  const entry: EntryDraft = { kind: 'booking', amountCents: -10000, text: 'Getränke', counterAccountId: null, splits: [split, { ...split, amountCents: -3000 }] };

  it('accepts splits that add up', () => expect(entryProblems(entry)).toEqual([]));

  it('names what is missing', () => {
    expect(entryProblems({ ...entry, splits: [split] })).toEqual(['sum']);
    expect(entryProblems({ ...entry, splits: [{ ...split, amountCents: -10000, categoryId: null }] })).toEqual(['category']);
    expect(entryProblems({ ...entry, amountCents: 0, text: ' ', splits: [] })).toEqual(['amount', 'text', 'category']);
  });

  it('needs a second account instead of splits for a transfer', () => {
    expect(entryProblems({ ...entry, kind: 'transfer', splits: [] })).toEqual(['counter-account']);
    expect(entryProblems({ ...entry, kind: 'transfer', splits: [], counterAccountId: 'a' })).toEqual([]);
  });
});

describe('balances', () => {
  it('names the first day of the current negative stretch', () => {
    const changes = [
      { date: '2026-12-12', amountCents: -6340 },
      { date: '2026-12-05', amountCents: -5000 },
      { date: '2026-12-06', amountCents: 5000 },
    ];
    expect(negativeSince('2026-01-01', 4000, changes)).toBe('2026-12-12');
    expect(negativeSince('2026-01-01', -100, [])).toBe('2026-01-01');
    expect(negativeSince('2026-01-01', 20000, changes)).toBeNull();
  });

  it('nets the changes of one day', () => {
    expect(negativeSince('2026-01-01', 0, [{ date: '2026-02-01', amountCents: -500 }, { date: '2026-02-01', amountCents: 500 }])).toBeNull();
  });
});

describe('tax and calendar', () => {
  it('takes the tax out of the gross amount', () => {
    expect(vatCents(10000, 19)).toBe(1597);
    expect(vatCents(-10000, 19)).toBe(-1597);
    expect(vatCents(10000, 0)).toBe(0);
  });

  it('knows the end of a month', () => {
    expect(monthEnd(2028, 2)).toBe('2028-02-29');
    expect(monthEnd(2026, 12)).toBe('2026-12-31');
    expect(nextMonth({ year: 2026, month: 12 })).toEqual({ year: 2027, month: 1 });
  });
});
