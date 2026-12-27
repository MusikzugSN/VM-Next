import { claimSplits, type ClaimToBook } from './claim-splits';

const known = new Map([
  ['craft', { direction: 'expense' as const, sphere: 'ideal' as const }],
  ['travel', { direction: 'expense' as const, sphere: 'purpose' as const }],
  ['donation', { direction: 'income' as const, sphere: 'ideal' as const }],
]);
const claim: ClaimToBook = {
  waived: false,
  projectId: 'camp',
  items: [
    { id: 'a', amountCents: 4890 },
    { id: 'b', amountCents: 1260 },
    { id: 'c', amountCents: 110 },
  ],
};
const choose = (a: string, b: string, c: string) => [
  { itemId: 'a', categoryId: a },
  { itemId: 'b', categoryId: b },
  { itemId: 'c', categoryId: c },
];
const brief = (splits: ReturnType<typeof claimSplits>) => splits.map((split) => [split.categoryId, split.amountCents, split.sphere]);

describe('claimSplits (BU-15, BU-16)', () => {
  it('adds up the items of a category and keeps the project', () => {
    const splits = claimSplits(claim, { categories: choose('craft', 'travel', 'craft'), donationCategoryId: null }, known);
    expect(brief(splits)).toEqual([
      ['craft', -5000, 'ideal'],
      ['travel', -1260, 'purpose'],
    ]);
    expect(splits.every((split) => split.projectId === 'camp')).toBe(true);
  });

  it('books an item without receipt like any other (BU-21)', () => {
    const items = [
      { id: 'a', amountCents: 4890, missingReason: null },
      { id: 'b', amountCents: 350, missingReason: 'Der Automat druckt keine Quittung.' },
    ];
    const categories = choose('craft', 'travel', 'craft').slice(0, 2);
    expect(brief(claimSplits({ ...claim, items }, { categories, donationCategoryId: null }, known))).toEqual([
      ['craft', -4890, 'ideal'],
      ['travel', -350, 'purpose'],
    ]);
    expect(brief(claimSplits({ ...claim, items, waived: true }, { categories, donationCategoryId: 'donation' }, known)).at(-1)).toEqual(['donation', 5240, 'ideal']);
  });

  it('balances a waived claim with a donation', () => {
    const splits = claimSplits({ ...claim, waived: true }, { categories: choose('craft', 'craft', 'craft'), donationCategoryId: 'donation' }, known);
    expect(brief(splits)).toEqual([
      ['craft', -6260, 'ideal'],
      ['donation', 6260, 'ideal'],
    ]);
  });

  it('needs a fitting category for every item and for the donation', () => {
    expect(() => claimSplits(claim, { categories: choose('craft', 'craft', 'craft').slice(1), donationCategoryId: null }, known)).toThrow();
    expect(() => claimSplits(claim, { categories: choose('craft', 'donation', 'craft'), donationCategoryId: null }, known)).toThrow();
    expect(() => claimSplits({ ...claim, waived: true }, { categories: choose('craft', 'craft', 'craft'), donationCategoryId: 'craft' }, known)).toThrow();
  });
});
