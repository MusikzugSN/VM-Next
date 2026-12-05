import { draftOf, emptyDraft, fieldsOf, sameDraft } from './member-draft';

describe('member draft (V-2)', () => {
  it('turns empty inputs into null and trims names', () => {
    const fields = fieldsOf({ ...emptyDraft(), firstName: ' Clara ', lastName: 'Brandt', gender: 'female', city: '  ' });
    expect(fields).toEqual({
      firstName: 'Clara',
      lastName: 'Brandt',
      birthDate: null,
      gender: 'female',
      email: null,
      phone: null,
      mobile: null,
      street: null,
      postalCode: null,
      city: null,
      entryDate: null,
    });
  });

  it('drops an unknown gender and round-trips the saved fields', () => {
    expect(fieldsOf({ ...emptyDraft(), firstName: 'A', lastName: 'B', gender: 'x' }).gender).toBeNull();
    const saved = fieldsOf({ ...emptyDraft('2026-12-01'), firstName: 'A', lastName: 'B', phone: '0151' });
    expect(sameDraft(draftOf(saved), { ...emptyDraft('2026-12-01'), firstName: 'A', lastName: 'B', phone: '0151' })).toBe(true);
  });
});
