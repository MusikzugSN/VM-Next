import { addFiles, applyDefaults, convertsOnUpload, fileNamesWithout, replacesSheet, replaceWithParts, suggestScores, suggestVoices, takenVoices, type UploadDefaults, type UploadItem } from './upload-model';

const NONE: UploadDefaults = { scoreId: null, scoreTitle: null, voiceId: null };
const MARCH: UploadDefaults = { scoreId: 'march', scoreTitle: 'Marsch', voiceId: null };

const pdf = (name: string, content = 'x') => new File([content], name, { type: 'application/pdf' });
const one = (defaults = NONE, patch: Partial<UploadItem> = {}) => addFiles([], [pdf('a.pdf')], defaults).map((item) => ({ ...item, ...patch }));

describe('scans on upload (N-10)', () => {
  it('converts only files that are approved right away', () => {
    const ready = one(NONE, { scoreId: 'march', voiceId: 'tp1' })[0];
    expect(convertsOnUpload(ready, true, 'bw')).toBe(true);
    expect(convertsOnUpload(ready, true, 'grayscale')).toBe(true);
    expect(convertsOnUpload(ready, true, 'original')).toBe(false);
    expect(convertsOnUpload(ready, false, 'bw')).toBe(false);
    expect(convertsOnUpload({ ...ready, voiceId: null }, true, 'bw')).toBe(false);
    expect(convertsOnUpload({ ...ready, scoreId: null }, true, 'bw')).toBe(false);
    expect(convertsOnUpload({ ...ready, problem: 'too-large' }, true, 'bw')).toBe(false);
  });
});

describe('upload defaults and suggestions (N-11)', () => {
  it('new files take the defaults', () => {
    expect(one(MARCH)[0]).toMatchObject({ scoreId: 'march', scoreTitle: 'Marsch', scoreSource: 'default', voiceId: null, voiceSource: null });
  });

  it('a default replaces a suggestion but not a value chosen by hand', () => {
    const [suggested] = applyDefaults(one(NONE, { scoreId: 'x', scoreTitle: 'X', scoreSource: 'suggested', voiceId: 'v', voiceSource: 'manual' }), { ...MARCH, voiceId: 'default' });
    expect(suggested).toMatchObject({ scoreId: 'march', scoreSource: 'default', voiceId: 'v', voiceSource: 'manual' });
    expect(applyDefaults(one(NONE, { scoreSource: 'manual' }), MARCH)[0].scoreId).toBeNull();
  });

  it('removing a default resets only the values it had set', () => {
    expect(applyDefaults(one(MARCH), NONE)[0]).toMatchObject({ scoreId: null, scoreTitle: null, scoreSource: null });
    expect(applyDefaults(one(NONE, { voiceId: 'v', voiceSource: 'suggested' }), NONE)[0].voiceId).toBe('v');
  });

  it('suggestions fill only open values, for every file with that name', () => {
    const items = addFiles([], [pdf('a.pdf'), pdf('a.pdf', 'longer'), pdf('b.pdf')], NONE);
    const scores = suggestScores(items, new Map([['a.pdf', { id: 's', title: 'S' }], ['b.pdf', null]]));
    expect(scores.map((item) => item.scoreId)).toEqual(['s', 's', null]);
    expect(suggestVoices(one(NONE, { voiceSource: 'manual' }), new Map([['a.pdf', { id: 'v' }]]))[0].voiceId).toBeNull();
  });

  it('asks once per file name and only for files that can be sent', () => {
    const items = addFiles([], [pdf('a.pdf'), pdf('a.pdf', 'longer'), new File(['x'], 'notiz.txt')], NONE);
    expect(fileNamesWithout(items, 'scoreSource')).toEqual(['a.pdf']);
    expect(fileNamesWithout(one(MARCH), 'scoreSource')).toEqual([]);
  });

  it('offers each voice only once per score', () => {
    const files = [
      { scoreId: 'a', voiceId: 'tp1' },
      { scoreId: 'a', voiceId: null },
      { scoreId: 'b', voiceId: null },
      { scoreId: null, voiceId: 'tp2' },
      { scoreId: null, voiceId: null },
    ];
    expect(files.map((file) => [...takenVoices(files, file)])).toEqual([[], ['tp1'], [], [], []]);
  });

  it('knows which files meet an existing sheet (N-12)', () => {
    const occupied = [{ scoreId: 's1', voiceId: 'tp1' }];
    expect(replacesSheet({ scoreId: 's1', voiceId: 'tp1' }, occupied)).toBe(true);
    expect(replacesSheet({ scoreId: 's1', voiceId: 'tp2' }, occupied)).toBe(false);
    expect(replacesSheet({ scoreId: 's2', voiceId: 'tp1' }, occupied)).toBe(false);
    expect(replacesSheet({ scoreId: null, voiceId: null }, occupied)).toBe(false);
  });

  it('keeps the assignment of split parts when a default changes', () => {
    const items = one();
    const parts = replaceWithParts(items, items[0].key, [{ file: pdf('p.pdf'), scoreId: 's', scoreTitle: 'S', voiceId: null, from: 1 }]);
    expect(applyDefaults(parts, { ...MARCH, voiceId: 'v' })[0]).toMatchObject({ scoreId: 's', voiceId: 'v' });
  });
});
