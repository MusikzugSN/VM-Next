import { createHash, randomBytes, randomInt } from 'node:crypto';
import { FORM_CODE_ALPHABET, FORM_CODE_LIMITS, formatFormCode } from '@vm-web/shared';

export function newFormCode(): string {
  let raw = '';
  for (let i = 0; i < FORM_CODE_LIMITS.length; i++) raw += FORM_CODE_ALPHABET[randomInt(FORM_CODE_ALPHABET.length)];
  return formatFormCode(raw);
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function newToken(): string {
  return randomBytes(24).toString('base64url');
}
