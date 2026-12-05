import { parseImportDate, toImportTable } from './import-table';

describe('import table (V-51)', () => {
  it('trims cells, keeps leading zeros and drops empty rows', () => {
    expect(toImportTable(['Vorname', ' PLZ '], [[' Anna ', '01069'], ['', '  '], ['Bert']])).toEqual({
      columns: ['Vorname', 'PLZ'],
      rows: [
        ['Anna', '01069'],
        ['Bert', ''],
      ],
    });
  });

  it('names empty headers and cuts cells beyond the header', () => {
    expect(toImportTable(['Vorname', ''], [['Anna', 'x', 'zu viel']])).toEqual({ columns: ['Vorname', 'Spalte 2'], rows: [['Anna', 'x']] });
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
