import { formatCsv, ImportFileError, parseCsv, parseImportDate, parseImportFile } from './import-parser';

const limits = { rows: 100, columns: 10 };

describe('import parser (V-51)', () => {
  it('reads CSV with semicolons, quotes and a BOM', () => {
    const csv = '\ufeffVorname;Nachname;Ort\r\nAnna;"Müller; geb. Schmidt";Talheim\r\n;;\r\nBert;"Sag ""Hallo""";\r\n';
    const table = parseImportFile(Buffer.from(csv, 'utf8'), 'mitglieder.csv', limits);
    expect(table).toEqual({ columns: ['Vorname', 'Nachname', 'Ort'], rows: [['Anna', 'Müller; geb. Schmidt', 'Talheim'], ['Bert', 'Sag "Hallo"', '']] });
  });

  it('detects commas and falls back to Latin-1', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('reads CSV without BOM as Windows-1252 with quotes and euro sign', () => {
    const bytes = Buffer.from([0x4e, 0x61, 0x6d, 0x65, 0x3b, 0x4f, 0x72, 0x74, 0x0a, 0x84, 0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x93, 0x3b, 0x80]);
    expect(parseImportFile(bytes, 'x.csv', limits).rows).toEqual([['„Müller“', '€']]);
  });

  it('keeps leading zeros as written', () => {
    expect(parseImportFile(Buffer.from('PLZ;Nummer\n01069;0042'), 'x.csv', limits).rows).toEqual([['01069', '0042']]);
  });

  it('rejects other files, XLSX included, and too many rows or columns', () => {
    expect(() => parseImportFile(Buffer.from('x'), 'x.pdf', limits)).toThrow(ImportFileError);
    expect(() => parseImportFile(Buffer.from('PK'), 'mitglieder.xlsx', limits)).toThrow('Only CSV files');
    expect(() => parseImportFile(Buffer.from('a\n'), 'x.csv', limits)).toThrow(ImportFileError);
    expect(() => parseImportFile(Buffer.from(['a', ...Array(101).fill('1')].join('\n')), 'x.csv', limits)).toThrow('More than 100 rows');
    expect(() => parseImportFile(Buffer.from(`${Array(11).fill('a').join(';')}\n1`), 'x.csv', limits)).toThrow('More than 10 columns');
  });

  it('reports too many rows instead of failing on very long files', () => {
    const csv = ['a;b', ...Array(300_000).fill('1;2')].join('\n');
    expect(() => parseImportFile(Buffer.from(csv), 'x.csv', limits)).toThrow('More than 100 rows');
  });

  it('writes a template that reads back unchanged', () => {
    const header = ['Vorname', 'Einwilligung: Fotos; Video', 'Sag "Hallo"', 'Straße'];
    const buffer = formatCsv([header]);
    expect(buffer.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(parseImportFile(Buffer.concat([buffer, Buffer.from('Anna;ja;x;Hauptstr. 1')]), 'vorlage.csv', limits)).toEqual({ columns: header, rows: [['Anna', 'ja', 'x', 'Hauptstr. 1']] });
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
