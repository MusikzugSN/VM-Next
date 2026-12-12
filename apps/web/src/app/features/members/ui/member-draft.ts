import { birthDateProblem, MEMBER_GENDERS, type MemberGender, type MemberMasterFields } from '@vm-web/shared';

export interface MemberDraft {
  firstName: string;
  lastName: string;
  birthDate: string;
  gender: string;
  email: string;
  phone: string;
  mobile: string;
  street: string;
  postalCode: string;
  city: string;
  entryDate: string;
}

export type MemberDraftKey = keyof MemberDraft;

export function emptyDraft(entryDate = ''): MemberDraft {
  return { firstName: '', lastName: '', birthDate: '', gender: '', email: '', phone: '', mobile: '', street: '', postalCode: '', city: '', entryDate };
}

export function draftOf(fields: MemberMasterFields): MemberDraft {
  return {
    firstName: fields.firstName,
    lastName: fields.lastName,
    birthDate: fields.birthDate ?? '',
    gender: fields.gender ?? '',
    email: fields.email ?? '',
    phone: fields.phone ?? '',
    mobile: fields.mobile ?? '',
    street: fields.street ?? '',
    postalCode: fields.postalCode ?? '',
    city: fields.city ?? '',
    entryDate: fields.entryDate ?? '',
  };
}

const orNull = (value: string) => value.trim() || null;

export function fieldsOf(draft: MemberDraft): MemberMasterFields {
  return {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    birthDate: orNull(draft.birthDate),
    gender: (MEMBER_GENDERS as readonly string[]).includes(draft.gender) ? (draft.gender as MemberGender) : null,
    email: orNull(draft.email),
    phone: orNull(draft.phone),
    mobile: orNull(draft.mobile),
    street: orNull(draft.street),
    postalCode: orNull(draft.postalCode),
    city: orNull(draft.city),
    entryDate: orNull(draft.entryDate),
  };
}

export function draftErrors(draft: MemberDraft, today: string): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!draft.firstName.trim()) errors['firstName'] = 'required';
  if (!draft.lastName.trim()) errors['lastName'] = 'required';
  const birthProblem = today ? birthDateProblem(orNull(draft.birthDate), orNull(draft.entryDate), today) : null;
  if (birthProblem) errors['birthDate'] = birthProblem;
  return errors;
}

export function sameDraft(a: MemberDraft, b: MemberDraft): boolean {
  return (Object.keys(a) as MemberDraftKey[]).every((key) => a[key] === b[key]);
}
