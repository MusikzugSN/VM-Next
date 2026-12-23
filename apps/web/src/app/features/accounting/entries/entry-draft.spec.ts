import { bodyOf, draftErrors, draftOf, problemsOf, restCents, withAmount, withSplit, withSplitAdded, withSplitRemoved, type EntrySource } from './entry-draft';

const entry: EntrySource = { kind: 'booking', accountId: 'a', counterAccountId: null, bookedOn: '2026-03-04', amountCents: -11900, text: 'Noten', contact: null, splits: [] };
const splits = [
  { amountCents: -10000, categoryId: 'c', sphere: 'ideal' as const, vatRate: 0 as const, areaId: null, projectId: null },
  { amountCents: -1900, categoryId: 'd', sphere: 'business' as const, vatRate: 19 as const, areaId: null, projectId: null },
];

describe('entry draft (BU-4)', () => {
  it('shows expenses as positive amounts and sends them negative', () => {
    const draft = draftOf({ ...entry, splits });
    expect([draft.direction, draft.amount, draft.splits.map((split) => split.amount)]).toEqual(['expense', '119,00', ['100,00', '19,00']]);
    expect(bodyOf(draft)).toMatchObject({ amountCents: -11900, splits });
    expect(bodyOf({ ...draft, direction: 'income' })).toMatchObject({ amountCents: 11900, splits: [{ amountCents: 10000 }, { amountCents: 1900 }] });
  });

  it('keeps the zero of a waived claim, whose parts cancel each other out (BU-16)', () => {
    const waived = [splits[0], { ...splits[0], amountCents: 10000 }];
    const draft = draftOf({ ...entry, amountCents: 0, splits: waived });
    expect([draft.amount, draft.splits.map((split) => split.amount)]).toEqual(['0,00', ['100,00', '−100,00']]);
    expect(problemsOf('booking', draft)).toEqual([]);
    expect(bodyOf(draft)).toMatchObject({ amountCents: 0, splits: waived });
  });

  it('keeps a single part equal to the total and suggests the rest for the next one', () => {
    const single = withAmount(draftOf(entry), '50,00');
    expect(single.splits[0].amount).toBe('50,00');
    const two = withSplitAdded(withSplit(single, 0, { amount: '30,00' }));
    expect(two.splits[1].amount).toBe('20,00');
    expect(restCents(two)).toBe(0);
    expect(withSplitRemoved(two, 0).splits.map((split) => split.amount)).toEqual(['50,00']);
  });

  it('drops the tax rate outside of taxable spheres', () => {
    const draft = draftOf({ ...entry, splits });
    expect(withSplit(draft, 1, { sphere: 'ideal' }).splits[1].vatRate).toBe(0);
  });

  it('reports amounts that are no amounts at their field and does not send them', () => {
    const draft = { ...draftOf({ ...entry, splits }), amount: 'viel' };
    expect(bodyOf(draft)).toBeNull();
    expect(draftErrors(draft)).toEqual({ amountCents: 'format' });
  });

  it('names what is missing before posting', () => {
    expect(problemsOf('booking', draftOf(entry))).toEqual(['category']);
    expect(problemsOf('booking', draftOf({ ...entry, splits: [splits[0]] }))).toEqual(['sum']);
    expect(problemsOf('booking', draftOf({ ...entry, splits }))).toEqual([]);
  });

  it('keeps transfers without parts', () => {
    const draft = draftOf({ ...entry, kind: 'transfer', counterAccountId: 'b' });
    expect([draft.amount, draft.splits]).toEqual(['119,00', []]);
    expect(problemsOf('transfer', draft)).toEqual([]);
  });
});
