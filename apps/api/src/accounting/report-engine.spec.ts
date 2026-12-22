import { assetRow, resultOf, sphereResults, type ReportFigure } from './report-engine';

const figure = (extra: Partial<ReportFigure>): ReportFigure => ({ year: 2026, category: 'Beiträge', direction: 'income', sphere: 'ideal', areaId: null, projectId: null, cents: 100, ...extra });

describe('Kassenbericht', () => {
  it('sums by the direction of the category, so a refund lowers expenses', () => {
    expect(resultOf([figure({ cents: 1000 }), figure({ direction: 'expense', cents: -700 }), figure({ direction: 'expense', cents: 200 })])).toEqual({ incomeCents: 1000, expenseCents: 500, resultCents: 500 });
    expect(resultOf([])).toEqual({ incomeCents: 0, expenseCents: 0, resultCents: 0 });
  });

  it('always shows four spheres and the rest only if there is one', () => {
    const { spheres, total } = sphereResults([figure({ cents: 500 }), figure({ year: 2025, cents: 300 })], 2026);
    expect(spheres.map((row) => row.sphere)).toEqual(['ideal', 'assets', 'purpose', 'business']);
    expect(spheres[0]).toEqual({ sphere: 'ideal', incomeCents: 500, expenseCents: 0, resultCents: 500, previousCents: 300, categories: [{ name: 'Beiträge', amountCents: 500 }] });
    expect(total).toMatchObject({ resultCents: 500, previousCents: 300 });
    expect(sphereResults([figure({ sphere: null, category: null })], 2026).spheres).toHaveLength(5);
  });

  it('takes an opening within the year as the start value', () => {
    const account = { openingCents: 1000, openingOn: '2026-03-01' };
    const changes = [
      { date: '2026-04-01', amountCents: 50 },
      { date: '2027-01-01', amountCents: 7 },
    ];
    expect(assetRow(account, changes, 2025)).toEqual({ startCents: 0, endCents: 0 });
    expect(assetRow(account, changes, 2026)).toEqual({ startCents: 1000, endCents: 1050 });
    expect(assetRow(account, changes, 2027)).toEqual({ startCents: 1050, endCents: 1057 });
  });
});
