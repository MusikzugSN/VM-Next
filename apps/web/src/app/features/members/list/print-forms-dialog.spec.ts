import { formRecipients } from './print-forms-dialog';

describe('formRecipients', () => {
  const check = { eligible: ['a', 'b', 'c'], withOpenForm: ['b'] };

  it('leaves out members with an open form when skipping', () => {
    expect(formRecipients(check, 'skip')).toEqual(['a', 'c']);
  });

  it('keeps every eligible member when replacing open forms', () => {
    expect(formRecipients(check, 'replace')).toEqual(['a', 'b', 'c']);
  });
});
