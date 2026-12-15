import { activeFilterCount, DEFAULT_HIDDEN_COLUMNS, parseScoreQuery, readHiddenColumns, scoreQueryParams, scoreTableQuery } from './score-query';

describe('score-query', () => {
  it('hides composer, duration and publisher columns until the person chose columns', () => {
    expect(readHiddenColumns(null)).toEqual(new Set(DEFAULT_HIDDEN_COLUMNS));
    expect(readHiddenColumns('[]')).toEqual(new Set());
    expect(readHiddenColumns('["arranger", 3]')).toEqual(new Set(['arranger']));
    expect(readHiddenColumns('kaputt')).toEqual(new Set(DEFAULT_HIDDEN_COLUMNS));
  });

  it('keeps the folder filter in the URL and sends it to the API', () => {
    const state = parseScoreQuery({ folderId: 'f1', tagId: 't1' });
    expect(state.folderId).toBe('f1');
    expect(scoreQueryParams(state)).toMatchObject({ folderId: 'f1', tagId: 't1' });
    expect(parseScoreQuery(scoreQueryParams(state))).toEqual(state);
    expect(scoreTableQuery(state).folderId).toBe('f1');
    expect(scoreTableQuery(parseScoreQuery({})).folderId).toBeUndefined();
  });

  it('counts the folder filter as an active filter', () => {
    expect(activeFilterCount(parseScoreQuery({}))).toBe(0);
    expect(activeFilterCount(parseScoreQuery({ folderId: 'f1' }))).toBe(1);
    expect(activeFilterCount(parseScoreQuery({ folderId: 'f1', tagId: 't1' }))).toBe(2);
  });
});
