import { takenByOthers } from './taken-values';

describe('takenByOthers', () => {
  const entries = [
    { score: 'a', voice: 'tp1' },
    { score: 'a', voice: 'tp2' },
    { score: 'b', voice: 'tp3' },
    { score: 'a', voice: null },
  ];
  const voice = (entry: (typeof entries)[number]) => entry.voice;

  it('collects the values of all other entries, without the own one and empty ones', () => {
    expect([...takenByOthers(entries, entries[0], voice)]).toEqual(['tp2', 'tp3']);
  });

  it('looks only at entries that compete', () => {
    expect([...takenByOthers(entries, entries[0], voice, (other) => other.score === 'a')]).toEqual(['tp2']);
  });

  it('contains the own value when another entry uses it as well', () => {
    const twice = [...entries, { score: 'a', voice: 'tp1' }];
    expect(takenByOthers(twice, twice[0], voice).has('tp1')).toBe(true);
  });
});
