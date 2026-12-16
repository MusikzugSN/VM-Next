import { fitsFolderNumber, folderNumberKey, highestNumericFolderNumber, nextFolderNumbers, splitFolderNumber, startNumberOf } from './folder-numbering';

describe('folder numbering (N-5)', () => {
  it('counts on from the start number', () => {
    expect(nextFolderNumbers('1', new Set(), 3)).toEqual(['1', '2', '3']);
  });

  it('skips taken numbers, also when starting inside them', () => {
    expect(nextFolderNumbers('3', new Set(['3', '4', '6']), 3)).toEqual(['5', '7', '8']);
  });

  it('handles numbers beyond the safe integer range', () => {
    expect(nextFolderNumbers('9007199254740993', new Set(['9007199254740993']), 2)).toEqual(['9007199254740994', '9007199254740995']);
  });

  it('starts after the highest numeric number and ignores free text', () => {
    expect(startNumberOf(null)).toBe('1');
    expect(startNumberOf('12')).toBe('13');
    expect(highestNumericFolderNumber(['2', 'A3', '12', '9'])).toBe('12');
    expect(highestNumericFolderNumber(['A3'])).toBeNull();
  });

  it('splits a typed number into number and suffix', () => {
    expect(splitFolderNumber(' 3a ')).toEqual({ number: '3', numberSuffix: 'a' });
    expect(splitFolderNumber('12')).toEqual({ number: '12', numberSuffix: null });
    expect(splitFolderNumber('A3')).toEqual({ number: 'A3', numberSuffix: null });
    expect(splitFolderNumber('3ab')).toEqual({ number: '3ab', numberSuffix: null });
  });

  it('compares numbers like the database: case-insensitive and as shown', () => {
    expect(folderNumberKey('20', 'a')).toBe(folderNumberKey('20', 'A'));
    expect(folderNumberKey('3A', null)).toBe(folderNumberKey('3', 'a'));
    expect(folderNumberKey('a3', null)).toBe(folderNumberKey('A3', null));
    expect(folderNumberKey('3', null)).not.toBe(folderNumberKey('3', 'a'));
  });

  it('knows the length limit of a number', () => {
    expect(fitsFolderNumber('9999999999')).toBe(true);
    expect(fitsFolderNumber('10000000000')).toBe(false);
  });
});
