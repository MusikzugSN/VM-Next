import {
  fitsFolderNumber,
  FOLDER_START_NUMBER_PATTERN,
  nextFolderNumbers,
  splitFolderNumber,
  type FolderAddScoresBody,
  type FolderNumberingResponse,
} from '@vm-web/shared';

export interface AssignScore {
  id: string;
  title: string;
}

export type NumberPreview = Record<string, string | null>;

export function validStartNumber(startNumber: string): boolean {
  return startNumber.trim() === '' || FOLDER_START_NUMBER_PATTERN.test(startNumber.trim());
}

export function previewNumbers(scores: readonly AssignScore[], numbering: FolderNumberingResponse, startNumber: string, manual: Readonly<Record<string, string>>): NumberPreview {
  const contained = new Set(numbering.containedScoreIds);
  const fresh = scores.filter((s) => !contained.has(s.id));
  const typed = (id: string) => manual[id]?.trim() ?? '';
  const taken = new Set(numbering.takenNumbers);
  for (const score of fresh) if (typed(score.id)) taken.add(typed(score.id));
  const automatic = fresh.filter((s) => !typed(s.id));
  const start = startNumber.trim() && validStartNumber(startNumber) ? startNumber.trim() : numbering.startNumber;
  const numbers = nextFolderNumbers(start, taken, automatic.length);
  const result: NumberPreview = {};
  let next = 0;
  for (const score of scores) {
    if (contained.has(score.id)) result[score.id] = null;
    else result[score.id] = typed(score.id) || numbers[next++];
  }
  return result;
}

export function addScoresBody(scores: readonly AssignScore[], startNumber: string, manual: Readonly<Record<string, string>>): FolderAddScoresBody {
  const start = startNumber.trim();
  return {
    ...(start ? { startNumber: start } : {}),
    entries: scores.map((score) => {
      const number = manual[score.id]?.trim();
      return number ? { scoreId: score.id, ...splitFolderNumber(number) } : { scoreId: score.id, numberSuffix: null };
    }),
  };
}

export function previewFits(preview: NumberPreview): boolean {
  return Object.values(preview).every((number) => number === null || fitsFolderNumber(number));
}

export function startError(fieldErrors: Readonly<Record<string, string>>): string | null {
  return fieldErrors['startNumber'] ?? null;
}

export function entryErrors(scores: readonly AssignScore[], fieldErrors: Readonly<Record<string, string>>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [field, code] of Object.entries(fieldErrors)) {
    const match = /^entries\/(\d+)\/(number|scoreId)$/.exec(field);
    const score = match ? scores[Number(match[1])] : undefined;
    if (score) result[score.id] = code;
  }
  return result;
}
