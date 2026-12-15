import { sql } from 'drizzle-orm';
import { naturalSortKey } from '../common/natural-sort';
import { folderEntries } from '../db/schema';

export function folderNumberSortKey(number: string, suffix: string | null | undefined): string {
  return naturalSortKey(number) + (suffix ?? '').toLowerCase();
}

export const displayFolderNumber = sql<string>`concat(${folderEntries.number}, coalesce(${folderEntries.numberSuffix}, ''))`;
