import type { CustomFieldType, FieldDefinition } from '@vm-web/shared';

export interface FieldDraft {
  name: string;
  type: CustomFieldType;
  required: boolean;
  options: string;
  purpose: string;
}

export function emptyDraft(): FieldDraft {
  return { name: '', type: 'text', required: false, options: '', purpose: '' };
}

export function draftFromField(field: FieldDefinition & { purpose?: string }): FieldDraft {
  return { name: field.name, type: field.type, required: field.required, options: field.options.map((o) => o.label).join('\n'), purpose: field.purpose ?? '' };
}

export function optionsFromText(text: string, existing: readonly { id: string; label: string }[]): { id?: string; label: string }[] {
  const byLabel = new Map(existing.map((o) => [o.label, o.id]));
  const seen = new Set<string>();
  const result: { id?: string; label: string }[] = [];
  for (const raw of text.split('\n')) {
    const label = raw.trim().slice(0, 100);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const id = byLabel.get(label);
    result.push(id ? { id, label } : { label });
  }
  return result;
}
