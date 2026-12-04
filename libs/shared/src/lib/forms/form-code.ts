export const FORM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const FORM_CODE_PREFIX = 'EW';
export const FORM_CODE_LIMITS = { length: 8, validDays: 90, maxAttempts: 5 } as const;
export const FORM_CODE_PATTERN = new RegExp(`^${FORM_CODE_PREFIX}-[${FORM_CODE_ALPHABET}]{4}-[${FORM_CODE_ALPHABET}]{4}$`);

export function formatFormCode(raw: string): string {
  return `${FORM_CODE_PREFIX}-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function normalizeFormCode(input: string): string | null {
  let compact = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (compact.length === FORM_CODE_LIMITS.length + FORM_CODE_PREFIX.length && compact.startsWith(FORM_CODE_PREFIX)) compact = compact.slice(FORM_CODE_PREFIX.length);
  if (compact.length !== FORM_CODE_LIMITS.length || [...compact].some((c) => !FORM_CODE_ALPHABET.includes(c))) return null;
  return formatFormCode(compact);
}

export function formCodeFromUrl(value: string): string | null {
  const last = value.trim().split(/[/?#]/).filter(Boolean).pop() ?? '';
  return normalizeFormCode(last) ?? normalizeFormCode(value);
}
