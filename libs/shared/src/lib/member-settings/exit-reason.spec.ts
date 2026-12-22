import { reasonRequiresNotice } from './statute.schema';

describe('reasonRequiresNotice (V-6, V-46)', () => {
  it('needs a notice unless the reason says otherwise', () => {
    expect(reasonRequiresNotice({ key: 'relocation' })).toBe(true);
    expect(reasonRequiresNotice({ key: 'deceased' })).toBe(false);
    expect(reasonRequiresNotice({ key: 'deceased', requiresNotice: true })).toBe(true);
    expect(reasonRequiresNotice({ key: 'expulsion', requiresNotice: false })).toBe(false);
  });
});
