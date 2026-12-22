import { chainHash, verifyChain, type ChainEntry } from './entry-chain';

const entry = (chainIndex: number, extra: Partial<ChainEntry> = {}): ChainEntry => ({
  chainIndex,
  number: `2026-000${chainIndex}`,
  kind: 'booking',
  accountId: 'a',
  counterAccountId: null,
  bookedOn: '2026-01-01',
  amountCents: 100 * chainIndex,
  text: 'Text',
  contact: null,
  reversesId: null,
  postedByName: 'Kim',
  postedAt: new Date('2026-01-02T10:00:00.123Z'),
  splits: [{ amountCents: 100 * chainIndex, categoryId: 'c', sphere: 'ideal', vatRate: 0, areaId: null, projectId: null }],
  receiptHashes: ['b', 'a'],
  ...extra,
});

function chain(...entries: ChainEntry[]) {
  let previous = '';
  const items = entries.map((item) => ({ ...item, chainHash: (previous = chainHash(previous, item)) }));
  return { items, head: { chainLength: items.length, chainHash: previous } };
}

describe('Prüfkette', () => {
  const { items, head } = chain(entry(1), entry(2), entry(3));

  it('accepts an untouched chain and does not depend on the receipt order', () => {
    expect(verifyChain(items, head)).toEqual({ length: 3, intact: true, brokenAt: null });
    expect(chainHash('', entry(1, { receiptHashes: ['a', 'b'] }))).toBe(items[0].chainHash);
    expect(verifyChain([], { chainLength: 0, chainHash: '' }).intact).toBe(true);
  });

  it.each([
    ['amount', { amountCents: 201 }],
    ['text', { text: 'Anders' }],
    ['receipt', { receiptHashes: ['a'] }],
    ['sphere', { splits: [{ ...items[1].splits[0], sphere: 'business' }] }],
  ])('names the first entry with a changed %s', (_, change) => {
    expect(verifyChain([items[0], { ...items[1], ...change }, items[2]], head)).toEqual({ length: 3, intact: false, brokenAt: '2026-0002' });
  });

  it('notices a missing entry in the middle and at the end', () => {
    expect(verifyChain([items[0], items[2]], head)).toMatchObject({ intact: false, brokenAt: '2026-0003' });
    expect(verifyChain(items.slice(0, 2), head)).toEqual({ length: 2, intact: false, brokenAt: null });
  });
});
