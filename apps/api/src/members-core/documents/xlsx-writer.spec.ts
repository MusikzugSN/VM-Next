import ExcelJS from 'exceljs';
import { columnName, writeXlsx, xmlText, type XlsxTable } from './xlsx-writer';

describe('writeXlsx', () => {
  const read = async (tables: readonly XlsxTable[]) => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await writeXlsx(tables, 'VM-Web')) as unknown as ArrayBuffer);
    return workbook;
  };
  const columns = (count: number) => Array.from({ length: count }, (_, i) => ({ header: `Spalte ${i + 1}`, width: 20 + i }));

  it('keeps special characters, line breaks and surrounding spaces', async () => {
    const row = [' vor und nach ', 'Zeile 1\nZeile 2', 'Müller ß 🎺', '<a & "b">', "O'Neill"];
    const workbook = await read([{ name: 'A & B', columns: columns(row.length), rows: [row] }]);
    expect(workbook.creator).toBe('VM-Web');
    expect(workbook.getWorksheet('A & B')?.getRow(2).values).toEqual([undefined, ...row]);
  });

  it('writes formula-like texts as text', async () => {
    const row = ['=1+1', '+49 7133 1', '-5', '@SUM(A1)'];
    const sheet = (await read([{ name: 'Liste', columns: columns(row.length), rows: [row] }])).getWorksheet('Liste');
    row.forEach((text, i) => {
      expect(sheet?.getCell(2, i + 1).value).toBe(text);
      expect(sheet?.getCell(2, i + 1).type).toBe(ExcelJS.ValueType.String);
    });
  });

  it('leaves out empty and non-finite values and keeps numbers', async () => {
    const sheet = (await read([{ name: 'Liste', columns: columns(4), rows: [[null, 34.5, Number.NaN, 0]] }])).getWorksheet('Liste');
    expect([1, 2, 3, 4].map((c) => sheet?.getCell(2, c).value)).toEqual([null, 34.5, null, 0]);
  });

  it('writes several sheets, a frozen bold header, widths and more than 26 columns', async () => {
    const workbook = await read([
      { name: 'Eins', columns: columns(30), rows: [Array.from({ length: 30 }, (_, i) => i)] },
      { name: 'Zwei', columns: columns(1), rows: [] },
    ]);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Eins', 'Zwei']);
    const [sheet] = workbook.worksheets;
    expect(sheet.getCell('AD1').value).toBe('Spalte 30');
    expect(sheet.getCell('AD1').font?.bold).toBe(true);
    expect(sheet.getCell('AD2').font?.bold).toBeFalsy();
    expect(sheet.getColumn(3).width).toBe(22);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });

  it('writes a large list completely', async () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => [i, `Eintrag ${i}`]);
    const sheet = (await read([{ name: 'Protokoll', columns: columns(2), rows }])).getWorksheet('Protokoll');
    expect(sheet?.rowCount).toBe(20_001);
    expect(sheet?.getRow(20_001).values).toEqual([undefined, 19_999, 'Eintrag 19999']);
  });

  it('shortens texts to the length Excel allows without splitting a character', async () => {
    const sheet = (await read([{ name: 'Liste', columns: columns(1), rows: [[`${'a'.repeat(32_766)}🎺`]] }])).getWorksheet('Liste');
    expect(sheet?.getCell('A2').value).toBe('a'.repeat(32_766));
  });
});

describe('xmlText', () => {
  it.each([
    ['a\u0001b\u000b', 'ab'],
    ['a\ud800b', 'ab'],
    ['a\r\nb\rc', 'a\nb\nc'],
    ['&<>"', '&amp;&lt;&gt;&quot;'],
  ])('turns %j into %j', (input, expected) => expect(xmlText(input)).toBe(expected));
});

describe('columnName', () => {
  it.each([[0, 'A'], [25, 'Z'], [26, 'AA'], [51, 'AZ'], [52, 'BA'], [701, 'ZZ'], [702, 'AAA']])('names column %i %s', (index, name) => expect(columnName(index)).toBe(name));
});
