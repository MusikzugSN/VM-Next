import { Readable } from 'node:stream';
import ExcelJS from 'exceljs';

export interface ParsedTable {
  columns: string[];
  rows: string[][];
}

export class ImportFileError extends Error {}

function cellText(value: ExcelJS.CellValue, numFmt?: string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && numFmt && /^0+$/.test(numFmt)) return String(value).padStart(numFmt.length, '0');
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('text' in value) return String(value.text);
    if ('result' in value) return cellText(value.result as ExcelJS.CellValue);
    return '';
  }
  return String(value);
}

function decode(buffer: Buffer): string {
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) return buffer.subarray(3).toString('utf8');
  const utf8 = buffer.toString('utf8');
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buffer) : utf8;
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = [';', ',', '\t'].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function toTable(matrix: string[][], limits: { rows: number; columns: number }): ParsedTable {
  const rows = matrix.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
  if (rows.length < 2) throw new ImportFileError('File needs a header row and at least one data row');
  if (rows.length - 1 > limits.rows) throw new ImportFileError(`More than ${limits.rows} rows`);
  const width = rows.reduce((max, r) => Math.max(max, r.length), 0);
  if (width > limits.columns) throw new ImportFileError(`More than ${limits.columns} columns`);
  const header = rows[0];
  const columns = Array.from({ length: width }, (_, i) => header[i] || `Spalte ${i + 1}`);
  return { columns, rows: rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? '')) };
}

export async function parseImportFile(buffer: Buffer, fileName: string, limits: { rows: number; columns: number }): Promise<ParsedTable> {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return toTable(parseCsv(decode(buffer)), limits);
  if (!lower.endsWith('.xlsx')) throw new ImportFileError('Only XLSX or CSV files');
  const matrix: string[][] = [];
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(Readable.from([buffer]), { sharedStrings: 'cache', styles: 'cache', hyperlinks: 'ignore', worksheets: 'emit', entries: 'ignore' });
  let sheets = 0;
  try {
    for await (const sheet of reader) {
      sheets++;
      for await (const row of sheet) {
        if (row.cellCount > limits.columns) throw new ImportFileError(`More than ${limits.columns} columns`);
        const values: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, col) => (values[col - 1] = cellText(cell.value, cell.numFmt)));
        if (values.some((v) => v && v.trim() !== '')) matrix.push(Array.from(values, (v) => v ?? ''));
        if (matrix.length - 1 > limits.rows) throw new ImportFileError(`More than ${limits.rows} rows`);
      }
      break;
    }
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    throw new ImportFileError('Not a readable XLSX file');
  }
  if (!sheets) throw new ImportFileError('Workbook has no sheet');
  return toTable(matrix, limits);
}

export function parseImportDate(value: string): string | null | 'invalid' {
  const text = value.trim();
  if (!text) return null;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  let [y, m, d] = match ? [Number(match[1]), Number(match[2]), Number(match[3])] : [0, 0, 0];
  if (!match) {
    match = /^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/.exec(text);
    if (!match) return 'invalid';
    d = Number(match[1]);
    m = Number(match[2]);
    y = Number(match[3]);
    if (match[3].length === 2) y += y > Number(String(new Date().getFullYear()).slice(2)) ? 1900 : 2000;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return 'invalid';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
