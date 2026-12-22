import { euroInput, parseEuro } from '@vm-web/shared';

const DIGITS = '(\\d{1,3}(\\.\\d{3})+|\\d+)(,\\d{1,2})?\\s*€?\\s*';

export const SIGNED_AMOUNT_PATTERN = `\\s*[+\\-−–]?\\s*${DIGITS}`;
export const POSITIVE_AMOUNT_PATTERN = `(?=.*[1-9])\\s*${DIGITS}`;

export type Direction = 'expense' | 'income';

export const directionOf = (cents: number): Direction => (cents > 0 ? 'income' : 'expense');

export const signOf = (direction: Direction): 1 | -1 => (direction === 'income' ? 1 : -1);

export const amountText = (cents: number): string => (cents === 0 ? '' : euroInput(cents));

export function centsOf(text: string): number | null {
  return text.trim() ? parseEuro(text) : 0;
}
