import { addScoresBody, entryErrors, previewNumbers, validStartNumber } from './assign-folders-model';

describe('assign folders (N-5)', () => {
  const scores = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B' },
    { id: 'c', title: 'C' },
    { id: 'd', title: 'D' },
  ];
  const numbering = { startNumber: '5', takenNumbers: ['2', '4', '6'], containedScoreIds: ['b'] };

  it('numbers on from the next free number in list order, contained scores get none', () => {
    expect(previewNumbers(scores, numbering, '', {})).toEqual({ a: '5', b: null, c: '7', d: '8' });
  });

  it('starts at the start number and skips taken ones', () => {
    expect(previewNumbers(scores, numbering, '1', {})).toEqual({ a: '1', b: null, c: '3', d: '5' });
  });

  it('a number typed by hand stays and shifts the others', () => {
    expect(previewNumbers(scores, numbering, '1', { c: '3', a: ' ' })).toEqual({ a: '1', b: null, c: '3', d: '5' });
    expect(previewNumbers(scores, numbering, '1', { a: '5' })).toEqual({ a: '5', b: null, c: '1', d: '3' });
  });

  it('ignores an invalid start number in the preview', () => {
    expect(validStartNumber('12')).toBe(true);
    expect(validStartNumber('')).toBe(true);
    expect(validStartNumber('A1')).toBe(false);
    expect(previewNumbers(scores, numbering, 'A1', {})).toEqual({ a: '5', b: null, c: '7', d: '8' });
  });

  it('sends only numbers typed by hand', () => {
    expect(addScoresBody(scores.slice(0, 2), '', { b: ' 9 ', a: '' })).toEqual({
      entries: [
        { scoreId: 'a', numberSuffix: null },
        { scoreId: 'b', number: '9', numberSuffix: null },
      ],
    });
    expect(addScoresBody(scores.slice(0, 1), ' 3 ', {}).startNumber).toBe('3');
  });

  it('maps field errors of the API back to the score', () => {
    expect(entryErrors(scores, { 'entries/2/number': 'taken', startNumber: 'invalid_format' })).toEqual({ c: 'taken' });
  });
});
