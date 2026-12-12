import { SEARCH_MAX } from '@vm-web/shared';

import { searchTerm, searchTooLong } from './search-term';

describe('search terms (M-4, M-8)', () => {
  it('drops a term that is longer than the API accepts', () => {
    const longest = 'a'.repeat(SEARCH_MAX);
    expect(searchTerm(` ${longest} `)).toBe(longest);
    expect(searchTooLong(` ${longest} `)).toBe(false);
    expect(searchTerm(`${longest}a`)).toBe('');
    expect(searchTooLong(`${longest}a`)).toBe(true);
  });
});
