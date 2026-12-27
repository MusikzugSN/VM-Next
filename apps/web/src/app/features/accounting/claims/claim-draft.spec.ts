import { EMPTY_CLAIM, filesOf, ibanText, isComplete, itemCents, metaOf, nextKey, paidBy, problemsByItem, totalCents, withItem, type ClaimDraft, type ClaimItemDraft } from './claim-draft';

const item = (change: Partial<ClaimItemDraft>): ClaimItemDraft => ({ key: 0, kind: 'receipt', text: 'Bastelbedarf', spentOn: '2026-12-17', amount: '48,90', km: '', reason: '', file: null, ...change });
const travel = item({ key: 1, kind: 'travel', text: 'Fahrt', amount: '', km: '42' });
const missing = item({ key: 2, kind: 'missing', text: 'Parkautomat', amount: '3,50', reason: ' Der Automat druckt keine Quittung. ' });
const options = {
  ensembles: [
    { id: 'club', name: 'Verein' },
    { id: 'youth', name: 'Jugend' },
  ],
  projects: [
    { id: 'camp', name: 'Zeltlager', ensemble: { id: 'youth', name: 'Jugend' } },
    { id: 'party', name: 'Fest', ensemble: null },
  ],
};
const draft: ClaimDraft = { ...EMPTY_CLAIM, title: ' Einkauf ', projectId: 'camp', iban: 'de89 3704 0044 0532 0130 00', items: [item({}), travel] };

describe('claim draft (BU-13)', () => {
  it('adds receipts and kilometres', () => {
    expect(itemCents(travel, 30)).toBe(1260);
    expect(totalCents(draft.items, 30)).toBe(6150);
    expect(itemCents(item({ amount: '-5' }), 30)).toBe(0);
    expect(itemCents(item({ kind: 'travel', km: '4,5' }), 30)).toBe(0);
  });

  it('knows when an item is complete', () => {
    expect(isComplete(item({}), 30, '2026-12-23')).toBe(true);
    expect(isComplete(item({ spentOn: '2026-12-24' }), 30, '2026-12-23')).toBe(false);
    expect(isComplete(item({ amount: '' }), 30, '2026-12-23')).toBe(false);
  });

  it('takes the cash desk from the project, then from the choice', () => {
    expect(paidBy(draft, options)).toBe('youth');
    expect(paidBy({ projectId: 'party', ensembleId: 'club' }, options)).toBe('club');
    expect(paidBy({ projectId: '', ensembleId: '' }, options)).toBe('');
    expect(paidBy({ projectId: '', ensembleId: '' }, { ...options, ensembles: [options.ensembles[0]] })).toBe('club');
  });

  it('builds the request and needs an IBAN unless the money is waived', () => {
    expect(metaOf(draft, options)).toEqual({
      title: 'Einkauf',
      ensembleId: 'youth',
      projectId: 'camp',
      iban: 'DE89370400440532013000',
      waived: false,
      items: [
        { kind: 'receipt', text: 'Bastelbedarf', spentOn: '2026-12-17', amountCents: 4890 },
        { kind: 'travel', text: 'Fahrt', spentOn: '2026-12-17', km: 42 },
      ],
    });
    expect(metaOf({ ...draft, iban: 'DE00' }, options)).toBeNull();
    expect(metaOf({ ...draft, iban: 'DE00', waived: true }, options)?.iban).toBeNull();
    expect(metaOf({ ...draft, items: [] }, options)).toBeNull();
  });

  it('replaces a known item and appends a new one', () => {
    expect(withItem(draft, { ...travel, km: '10' }).items.map((candidate) => candidate.km)).toEqual(['', '10']);
    expect(withItem(draft, item({ key: nextKey(draft.items) })).items.map((candidate) => candidate.key)).toEqual([0, 1, 2]);
  });

  it('finds the item of a rejected file', () => {
    expect(problemsByItem([travel, item({ key: 7 })], { 0: 'damaged' })).toEqual({ 7: 'damaged' });
  });

  it('needs an amount and a reason for an item without receipt (BU-21)', () => {
    expect(itemCents(missing, 30)).toBe(350);
    expect(isComplete(missing, 30, '2026-12-23')).toBe(true);
    expect(isComplete({ ...missing, reason: '  ' }, 30, '2026-12-23')).toBe(false);
    expect(isComplete({ ...missing, amount: '' }, 30, '2026-12-23')).toBe(false);
    expect(metaOf({ ...draft, items: [missing] }, options)?.items).toEqual([{ kind: 'missing', text: 'Parkautomat', spentOn: '2026-12-17', amountCents: 350, reason: 'Der Automat druckt keine Quittung.' }]);
  });

  it('keeps files and file problems at their receipts when the kinds are mixed (BU-21)', () => {
    const [first, second] = [new File(['a'], 'a.pdf'), new File(['b'], 'b.pdf')];
    const mixed = [missing, item({ key: 5, file: first }), travel, { ...missing, key: 6 }, item({ key: 7, file: second })];
    expect(totalCents(mixed, 30)).toBe(350 + 4890 + 1260 + 350 + 4890);
    expect(metaOf({ ...draft, items: mixed }, options)?.items.map((body) => body.kind)).toEqual(['missing', 'receipt', 'travel', 'missing', 'receipt']);
    expect(filesOf(mixed)).toEqual([first, second]);
    expect(problemsByItem(mixed, { 0: 'damaged', 1: 'unsupported' })).toEqual({ 5: 'damaged', 7: 'unsupported' });
  });

  it('groups an IBAN', () => {
    expect(ibanText('de89370400440532013000')).toBe('DE89 3704 0044 0532 0130 00');
  });
});
