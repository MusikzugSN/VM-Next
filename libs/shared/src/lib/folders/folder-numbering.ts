import { FOLDER_NUMBER_MAX } from './folder-entries.schema';

const NUMERIC = /^[0-9]{1,15}$/;

export function isNumericFolderNumber(number: string): boolean {
  return NUMERIC.test(number);
}

export function highestNumericFolderNumber(numbers: Iterable<string>): string | null {
  let highest: bigint | null = null;
  for (const number of numbers) {
    if (!NUMERIC.test(number)) continue;
    const value = BigInt(number);
    if (highest === null || value > highest) highest = value;
  }
  return highest === null ? null : String(highest);
}

export function startNumberOf(highest: string | null): string {
  return highest === null ? '1' : String(BigInt(highest) + BigInt(1));
}

export function nextFolderNumbers(start: string, taken: ReadonlySet<string>, count: number): string[] {
  const result: string[] = [];
  let next = BigInt(start);
  while (result.length < count) {
    const candidate = String(next);
    if (!taken.has(candidate)) result.push(candidate);
    next += BigInt(1);
  }
  return result;
}

export function fitsFolderNumber(number: string): boolean {
  return number.length <= FOLDER_NUMBER_MAX;
}

const NUMBER_WITH_SUFFIX = /^([0-9]+)([A-Za-z])$/;

export function splitFolderNumber(text: string): { number: string; numberSuffix: string | null } {
  const trimmed = text.trim();
  const match = NUMBER_WITH_SUFFIX.exec(trimmed);
  return match ? { number: match[1], numberSuffix: match[2] } : { number: trimmed, numberSuffix: null };
}

export function folderNumberKey(number: string, suffix: string | null | undefined): string {
  const split = suffix ? { number: number.trim(), numberSuffix: suffix.trim() } : splitFolderNumber(number);
  return `${split.number.toLowerCase()}\u0000${(split.numberSuffix ?? '').toLowerCase()}`;
}
