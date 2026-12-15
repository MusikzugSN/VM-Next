import { highestNumericFolderNumber, nextFolderNumbers, startNumberOf } from './folder-numbering';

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
});
