import type { CreateScoreBody, CustomFieldValue, FieldDefinition, ScoreDetailsResponse } from '@vm-web/shared';

import { formatDuration, parseDuration } from './score-query';

export interface ScoreFormInput {
  title: string;
  composer: string;
  arranger: string;
  publisher: string;
  publisherNumber: string;
  duration: string;
  tagIds: string[];
  custom: Record<string, string | string[] | boolean>;
}

export type ScoreFormErrors = Record<string, string>;

export function emptyScoreForm(): ScoreFormInput {
  return { title: '', composer: '', arranger: '', publisher: '', publisherNumber: '', duration: '', tagIds: [], custom: {} };
}

export function scoreFormFromDetails(details: ScoreDetailsResponse, fields: readonly FieldDefinition[]): ScoreFormInput {
  const custom: ScoreFormInput['custom'] = {};
  for (const field of fields) {
    const value = details.customFields[field.id];
    if (field.type === 'multiselect') custom[field.id] = Array.isArray(value) ? value.map(String) : [];
    else if (field.type === 'boolean') custom[field.id] = value === true;
    else custom[field.id] = value === null || value === undefined ? '' : String(value);
  }
  return {
    title: details.title,
    composer: details.composer ?? '',
    arranger: details.arranger ?? '',
    publisher: details.publisher ?? '',
    publisherNumber: details.publisherNumber ?? '',
    duration: formatDuration(details.durationSeconds),
    tagIds: details.tags.map((tag) => tag.id),
    custom,
  };
}

export function withCurrentFields(input: ScoreFormInput, details: ScoreDetailsResponse, fields: readonly FieldDefinition[]): ScoreFormInput {
  return { ...input, custom: { ...scoreFormFromDetails(details, fields).custom, ...input.custom } };
}

function existingOptions(raw: string | string[] | boolean | undefined, field: FieldDefinition): string[] {
  const chosen = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return chosen.filter((id) => field.options.some((option) => option.id === id));
}

const text = (value: string): string | null => value.trim() || null;

export function buildScoreBody(input: ScoreFormInput, fields: readonly FieldDefinition[]): { body?: Omit<CreateScoreBody, 'folders'>; errors: ScoreFormErrors } {
  const errors: ScoreFormErrors = {};
  if (!input.title.trim()) errors['title'] = 'required';
  const duration = parseDuration(input.duration);
  if (Number.isNaN(duration)) errors['durationSeconds'] = 'invalid_format';

  const customFields: Record<string, CustomFieldValue> = {};
  for (const field of fields) {
    const raw = input.custom[field.id];
    let value: CustomFieldValue = null;
    switch (field.type) {
      case 'multiselect':
        value = existingOptions(raw, field);
        if (!value.length) value = null;
        break;
      case 'select':
        value = existingOptions(raw, field)[0] ?? null;
        break;
      case 'boolean':
        value = raw === true;
        break;
      case 'number': {
        const s = typeof raw === 'string' ? raw.trim().replace(',', '.') : '';
        if (s) {
          const n = Number(s);
          if (Number.isNaN(n)) errors[`customFields/${field.id}`] = 'invalid_type';
          else value = n;
        }
        break;
      }
      default:
        value = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    }
    if (field.required && field.type !== 'boolean' && value === null && !errors[`customFields/${field.id}`]) {
      errors[`customFields/${field.id}`] = 'required';
    }
    customFields[field.id] = value;
  }

  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    body: {
      title: input.title.trim(),
      composer: text(input.composer),
      arranger: text(input.arranger),
      publisher: text(input.publisher),
      publisherNumber: text(input.publisherNumber),
      durationSeconds: duration,
      customFields,
      tagIds: input.tagIds,
    },
  };
}
