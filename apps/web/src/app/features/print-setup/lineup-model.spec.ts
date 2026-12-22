import { clampCopies, lineupBody, sameLineup, toggleVoices, totalCopies } from './lineup-model';

describe('lineup model', () => {
  it('adds voices with one copy, keeps copies already set and removes voices', () => {
    const start = new Map([['a', 3]]);
    expect([...toggleVoices(start, ['a', 'b'], true)]).toEqual([
      ['a', 3],
      ['b', 1],
    ]);
    expect([...toggleVoices(start, ['a'], false)]).toEqual([]);
  });

  it('keeps copies between 1 and 20', () => {
    expect([clampCopies(0), clampCopies(2.4), clampCopies(25), clampCopies(Number.NaN)]).toEqual([1, 2, 20, 1]);
  });

  it('sends the voices in instrument order with their copies', () => {
    const draft = new Map([
      ['b', 2],
      ['a', 1],
    ]);
    expect(lineupBody(draft, ['a', 'x', 'b'])).toEqual({
      voices: [
        { voiceId: 'a', copies: 1 },
        { voiceId: 'b', copies: 2 },
      ],
    });
    expect(totalCopies(draft)).toBe(3);
  });

  it('keeps voices the instrument list does not know yet', () => {
    expect(lineupBody(new Map([['b', 2], ['a', 1]]), ['a']).voices.map((v) => v.voiceId)).toEqual(['a', 'b']);
    expect(lineupBody(new Map([['b', 2]]), []).voices).toEqual([{ voiceId: 'b', copies: 2 }]);
  });

  it('notices changed copies, not only changed voices', () => {
    expect(sameLineup(new Map([['a', 1]]), new Map([['a', 1]]))).toBe(true);
    expect(sameLineup(new Map([['a', 1]]), new Map([['a', 2]]))).toBe(false);
  });
});
