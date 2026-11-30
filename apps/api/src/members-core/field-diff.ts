export interface FieldChange {
  field: string;
  oldValue: string | null;
  newValue: string | null;
}

function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

export function diffFields(before: Readonly<Record<string, unknown>> | null, after: Readonly<Record<string, unknown>> | null): FieldChange[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  return keys.flatMap((field) => {
    const oldValue = asText(before?.[field]);
    const newValue = asText(after?.[field]);
    return oldValue === newValue ? [] : [{ field, oldValue, newValue }];
  });
}
