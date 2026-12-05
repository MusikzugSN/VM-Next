import { IMPORT_LIMITS } from '@vm-web/shared';

import { parseCsv } from '../../../shared/csv/csv';
import { importFileProblem, importUploadBody, withoutLongCells } from './import-file';

describe('import file (V-51)', () => {
  it('sends header and cells of a valid file, leading zeros included', () => {
    const table = parseCsv('Vorname;PLZ\nAnna;01069\n\nBen;"07745"');
    expect(importFileProblem(table)).toBeNull();
    expect(importUploadBody('update', 'mitglieder.csv', table)).toEqual({
      mode: 'update',
      fileName: 'mitglieder.csv',
      columns: ['Vorname', 'PLZ'],
      rows: [
        ['Anna', '01069'],
        ['Ben', '07745'],
      ],
    });
  });

  it('names the first problem of a file before anything is uploaded', () => {
    expect(importFileProblem(parseCsv('Vorname;Nachname'))).toBe('empty');
    expect(importFileProblem(parseCsv(['Vorname', ...Array(IMPORT_LIMITS.rows + 1).fill('Anna')].join('\n')))).toBe('rows');
    expect(importFileProblem(parseCsv(`${Array(IMPORT_LIMITS.columns + 1).fill('a').join(';')}\n1`))).toBe('columns');
  });

  it('leaves cells that are too long empty and names them', () => {
    const long = 'x'.repeat(IMPORT_LIMITS.cellLength + 1);
    const { table, ignored } = withoutLongCells(parseCsv(`Vorname;Bemerkung\nAnna;${long}\nBen;kurz`));
    expect(table.rows.map((r) => r.cells)).toEqual([
      ['Anna', ''],
      ['Ben', 'kurz'],
    ]);
    expect(ignored).toEqual([{ line: 2, column: 'Bemerkung' }]);
    expect(importFileProblem(table)).toBeNull();
  });

  it('accepts wide files and stops only at the request size', () => {
    const headers = Array.from({ length: 120 }, (_, i) => `Feld ${i + 1}`);
    const wide = { headers, rows: [{ line: 2, cells: headers.map(() => 'x') }], delimiter: ';' as const, encoding: 'utf-8' as const };
    expect(importFileProblem(wide)).toBeNull();
    const cell = 'x'.repeat(IMPORT_LIMITS.cellLength);
    const rows = Array.from({ length: 1000 }, (_, i) => ({ line: i + 2, cells: headers.slice(0, 30).map(() => cell) }));
    expect(importFileProblem({ ...wide, headers: headers.slice(0, 30), rows })).toBe('size');
  });
});
