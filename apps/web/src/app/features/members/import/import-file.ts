import { IMPORT_LIMITS, type ImportMode, type ImportUploadBody } from '@vm-web/shared';

import type { CsvTable } from '../../../shared/csv/csv';

export type ImportFileProblem = 'empty' | 'rows' | 'columns' | 'size';

export interface IgnoredCell {
  line: number;
  column: string;
}

export function withoutLongCells(table: CsvTable): { table: CsvTable; ignored: IgnoredCell[] } {
  const max = IMPORT_LIMITS.cellLength;
  const headers = table.headers.map((name) => name.slice(0, max));
  const ignored: IgnoredCell[] = [];
  const rows = table.rows.map((row) => ({
    line: row.line,
    cells: row.cells.map((cell, i) => {
      if (cell.length <= max) return cell;
      ignored.push({ line: row.line, column: headers[i] });
      return '';
    }),
  }));
  return { table: { ...table, headers, rows }, ignored };
}

export function importFileProblem(table: CsvTable): ImportFileProblem | null {
  if (!table.headers.length || !table.rows.length) return 'empty';
  if (table.rows.length > IMPORT_LIMITS.rows) return 'rows';
  if (table.headers.length > IMPORT_LIMITS.columns) return 'columns';
  if (new TextEncoder().encode(JSON.stringify(importUploadBody('create', '', table))).length > IMPORT_LIMITS.requestBytes) return 'size';
  return null;
}

export function importUploadBody(mode: ImportMode, fileName: string, table: CsvTable): ImportUploadBody {
  return { mode, fileName: fileName.slice(0, IMPORT_LIMITS.fileName), columns: table.headers, rows: table.rows.map((row) => row.cells) };
}
