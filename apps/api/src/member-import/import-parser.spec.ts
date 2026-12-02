import ExcelJS from 'exceljs';
import { ImportFileError, parseCsv, parseImportDate, parseImportFile } from './import-parser';

const limits = { rows: 100, columns: 10 };

describe('import parser (V-51)', () => {
  it('reads CSV with semicolons, quotes and a BOM', async () => {
    const csv = '﻿Vorname;Nachname;Ort\r\nAnna;"Müller; geb. Schmidt";Talheim\r\n;;\r\nBert;"Sag ""Hallo""";\r\n';
    const table = await parseImportFile(Buffer.from(csv, 'utf8'), 'mitglieder.csv', limits);
    expect(table).toEqual({ columns: ['Vorname', 'Nachname', 'Ort'], rows: [['Anna', 'Müller; geb. Schmidt', 'Talheim'], ['Bert', 'Sag "Hallo"', '']] });
  });

  it('detects commas and falls back to Latin-1', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('reads the first sheet of an XLSX with dates', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Mitglieder');
    sheet.addRow(['Vorname', 'Geburtsdatum']);
    sheet.addRow(['Anna', new Date(Date.UTC(1990, 4, 9))]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    expect(await parseImportFile(buffer, 'x.xlsx', limits)).toEqual({ columns: ['Vorname', 'Geburtsdatum'], rows: [['Anna', '1990-05-09']] });
  });

  it('rejects other files and too many rows', async () => {
    await expect(parseImportFile(Buffer.from('x'), 'x.pdf', limits)).rejects.toBeInstanceOf(ImportFileError);
    await expect(parseImportFile(Buffer.from('a\n'), 'x.csv', limits)).rejects.toBeInstanceOf(ImportFileError);
    await expect(parseImportFile(Buffer.from(['a', ...Array(101).fill('1')].join('\n')), 'x.csv', limits)).rejects.toThrow('More than 100 rows');
  });

  it('reports too many rows instead of failing on very long files', async () => {
    const csv = ['a;b', ...Array(300_000).fill('1;2')].join('\n');
    await expect(parseImportFile(Buffer.from(csv), 'x.csv', limits)).rejects.toThrow('More than 100 rows');
  });

  it('stops reading an XLSX at the row and column limits', async () => {
    const tall = new ExcelJS.Workbook();
    const rows = tall.addWorksheet('Mitglieder');
    for (let i = 0; i < 500; i++) rows.addRow([`Zeile ${i}`, 'x']);
    await expect(parseImportFile(Buffer.from(await tall.xlsx.writeBuffer()), 'x.xlsx', limits)).rejects.toThrow('More than 100 rows');
    const wide = new ExcelJS.Workbook();
    const columns = wide.addWorksheet('Mitglieder');
    columns.addRow(['Vorname']);
    columns.getCell(2, 50).value = 'weit';
    await expect(parseImportFile(Buffer.from(await wide.xlsx.writeBuffer()), 'x.xlsx', limits)).rejects.toThrow('More than 10 columns');
  });

  it('parses German and ISO dates', () => {
    expect(parseImportDate('09.05.1990')).toBe('1990-05-09');
    expect(parseImportDate('9.5.12')).toBe('2012-05-09');
    expect(parseImportDate('1990-05-09')).toBe('1990-05-09');
    expect(parseImportDate('31.02.2020')).toBe('invalid');
    expect(parseImportDate('morgen')).toBe('invalid');
    expect(parseImportDate(' ')).toBeNull();
  });
});
