import { CLAIM_REASON_MAX, claimAmountCents, claimItemBodySchema } from './claims.schema';

const missing = { kind: 'missing', text: 'Parkautomat', spentOn: '2026-12-17', amountCents: 350, reason: ' Der Automat druckt keine Quittung. ' };
const fits = (change: Record<string, unknown>) => claimItemBodySchema.safeParse({ ...missing, ...change }).success;

describe('claim item without receipt (BU-21)', () => {
  it('counts its amount and trims the reason', () => {
    const item = claimItemBodySchema.parse(missing);
    expect(item).toEqual({ ...missing, reason: 'Der Automat druckt keine Quittung.' });
    expect(claimAmountCents(item, 30)).toBe(350);
  });

  it('needs a reason and an amount', () => {
    expect(fits({ reason: undefined })).toBe(false);
    expect(fits({ reason: '  ' })).toBe(false);
    expect(fits({ reason: 'x'.repeat(CLAIM_REASON_MAX + 1) })).toBe(false);
    expect(fits({ amountCents: 0 })).toBe(false);
    expect(fits({ amountCents: undefined, km: 5 })).toBe(false);
  });
});
