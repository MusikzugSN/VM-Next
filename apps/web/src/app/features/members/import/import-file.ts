import { IMPORT_LIMITS, type ImportMode, type ImportUploadBody } from '@vm-web/shared';

import type { CsvTable } from '../../../shared/csv/csv';

export type ImportFileProblem = 'empty' | 'rows' | 'columns' | 'cell' | 'size';

export function importFileProblem(table: CsvTable): ImportFileProblem | null {
  if (!table.headers.length || !table.rows.length) return 'empty';
  if (table.rows.length > IMPORT_LIMITS.rows) return 'rows';
  if (table.headers.length > IMPORT_LIMITS.columns) return 'columns';
  const tooLong = (cell: string) => cell.length > IMPORT_LIMITS.cellLength;
  if (table.headers.some(tooLong) || table.rows.some((row) => row.cells.some(tooLong))) return 'cell';
  if (new TextEncoder().encode(JSON.stringify(importUploadBody('create', '', table))).length > IMPORT_LIMITS.requestBytes) return 'size';
  return null;
}

export function importUploadBody(mode: ImportMode, fileName: string, table: CsvTable): ImportUploadBody {
  return { mode, fileName: fileName.slice(0, IMPORT_LIMITS.fileName), columns: table.headers, rows: table.rows.map((row) => row.cells) };
}
