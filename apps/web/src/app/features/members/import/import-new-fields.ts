import { MEMBER_FIELD_LIMITS, SHORT_NAME_MAX, type CreateImportFieldsBody, type CustomFieldType, type ImportMappingResponse } from '@vm-web/shared';

type Column = ImportMappingResponse['columns'][number];

export const NEW_FIELD_TARGET = 'new';

export interface NewFieldDraft {
  name: string;
  type: CustomFieldType;
  purpose: string;
}

export type NewFieldErrors = Record<number, Partial<Record<keyof NewFieldDraft, string>>>;

export function newFieldDraft(column: Column, purpose: string): NewFieldDraft {
  return { name: column.header.trim().slice(0, SHORT_NAME_MAX), type: column.suggestedType, purpose };
}

export function newFieldsBody(indexes: readonly number[], drafts: Record<number, NewFieldDraft>): CreateImportFieldsBody {
  return { fields: indexes.map((index) => ({ index, name: drafts[index].name.trim(), type: drafts[index].type, purpose: drafts[index].purpose.trim() })) };
}

function purposeProblem(draft: NewFieldDraft): string | null {
  const length = draft.purpose.trim().length;
  if (!length) return 'required';
  return length < MEMBER_FIELD_LIMITS.purpose.min ? 'purpose_too_short' : null;
}

export function newFieldProblems(indexes: readonly number[], drafts: Record<number, NewFieldDraft>): NewFieldErrors {
  const errors: NewFieldErrors = {};
  const names = indexes.map((i) => drafts[i].name.trim().toLowerCase());
  indexes.forEach((index, n) => {
    const draft = drafts[index];
    const problem: NewFieldErrors[number] = {};
    if (!draft.name.trim()) problem.name = 'required';
    else if (names.indexOf(names[n]) !== n) problem.name = 'name_taken';
    const purpose = purposeProblem(draft);
    if (purpose) problem.purpose = purpose;
    if (Object.keys(problem).length) errors[index] = problem;
  });
  return errors;
}

export function errorsByColumn(indexes: readonly number[], drafts: Record<number, NewFieldDraft>, errors: readonly { path: string; code: string }[]): NewFieldErrors {
  const result: NewFieldErrors = {};
  for (const { path, code } of errors) {
    const match = /^\/body\/fields\/(\d+)\/(name|type|purpose)/.exec(path);
    const index = match ? indexes[Number(match[1])] : undefined;
    if (!match || index === undefined) continue;
    result[index] = { ...result[index], [match[2]]: match[2] === 'purpose' && code === 'too_small' ? (purposeProblem(drafts[index]) ?? code) : code };
  }
  return result;
}
