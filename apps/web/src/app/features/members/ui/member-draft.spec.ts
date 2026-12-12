import { draftErrors, draftOf, emptyDraft, fieldsOf, sameDraft } from './member-draft';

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

  it('asks for both names and a plausible birth date (V-1, V-3)', () => {
    expect(draftErrors({ ...emptyDraft(), firstName: ' ' }, '2026-12-01')).toEqual({ firstName: 'required', lastName: 'required' });
    expect(draftErrors({ ...emptyDraft(), firstName: 'A', lastName: 'B', birthDate: '2028-12-24' }, '2026-12-01')).toEqual({ birthDate: 'date_in_future' });
    expect(draftErrors({ ...emptyDraft('2020-01-01'), firstName: 'A', lastName: 'B', birthDate: '2021-01-01' }, '2026-12-01')).toEqual({ birthDate: 'after_entry_date' });
  });

  it('drops an unknown gender and round-trips the saved fields', () => {
    expect(fieldsOf({ ...emptyDraft(), firstName: 'A', lastName: 'B', gender: 'x' }).gender).toBeNull();
    const saved = fieldsOf({ ...emptyDraft('2026-12-01'), firstName: 'A', lastName: 'B', phone: '0151' });
    expect(sameDraft(draftOf(saved), { ...emptyDraft('2026-12-01'), firstName: 'A', lastName: 'B', phone: '0151' })).toBe(true);
  });
});
