import { excelSheetName, germanDate, replaceUnsupported, wrapText } from './text-layout';

const width = (s: string) => s.length;

describe('wrapText', () => {
  it('breaks at spaces within the width', () => {
    expect(wrapText('eins zwei drei vier', 9, width)).toEqual(['eins zwei', 'drei vier']);
  });

  it('keeps line breaks and empty lines', () => {
    expect(wrapText('a\n\nb', 10, width)).toEqual(['a', '', 'b']);
  });

  it('splits words longer than a line', () => {
    expect(wrapText('Mitgliedschaftsmodell', 8, width)).toEqual(['Mitglied', 'schaftsm', 'odell']);
  });
});

describe('replaceUnsupported', () => {
  it('replaces characters the font cannot encode', () => {
    expect(replaceUnsupported('Grüße 🎺', (c) => c !== '🎺')).toBe('Grüße ?');
  });
});

describe('germanDate', () => {
  it('formats ISO dates as DD.MM.YYYY', () => {
    expect(germanDate('2027-01-05')).toBe('05.01.2027');
  });
});

describe('excelSheetName', () => {
  it('removes forbidden characters, shortens to 31 characters and avoids duplicates', () => {
    expect(excelSheetName('Ehrungen 2026/2027', new Set())).toBe('Ehrungen 2026 2027');
    expect(excelSheetName('x'.repeat(40), new Set())).toHaveLength(31);
    expect(excelSheetName('Liste', new Set(['liste']))).toBe('Liste 2');
    expect(excelSheetName('[]', new Set())).toBe('Tabelle');
    expect(excelSheetName("'Liste'", new Set())).toBe('Liste');
  });
});
