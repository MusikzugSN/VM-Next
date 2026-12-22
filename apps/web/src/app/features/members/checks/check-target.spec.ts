import { checkTarget } from './check-target';

describe('checkTarget (V-42)', () => {
  it.each([
    [{ kind: 'missing-fields', target: 'master-data' as const, fields: ['street' as const, 'city' as const] }, null, 'field-street'],
    [{ kind: 'invalid-email', target: 'master-data' as const, fields: [] }, null, 'field-email'],
    [{ kind: 'minor-without-guardian', target: 'master-data' as const, fields: [] }, null, 'h-guardians'],
    [{ kind: 'no-membership', target: 'membership' as const, fields: [] }, 'membership', 'h-no-membership'],
    [{ kind: 'open-consents', target: 'privacy' as const, fields: [] }, 'privacy', undefined],
  ])('opens tab and section for %o', (item, tab, fragment) => {
    expect(checkTarget(item)).toEqual({ query: { tab }, fragment });
  });
});
