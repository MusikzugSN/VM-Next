import { IMPORT_LIMITS } from '@vm-web/shared';

import { parseCsv } from '../../../shared/csv/csv';
import { importFileProblem, importUploadBody } from './import-file';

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
    expect(importFileProblem(parseCsv(`Vorname\n${'x'.repeat(IMPORT_LIMITS.cellLength + 1)}`))).toBe('cell');
  });
});
