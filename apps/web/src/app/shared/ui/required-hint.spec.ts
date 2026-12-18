import { showsRequiredHint } from './required-hint';

const form = (html: string) => {
  const element = document.createElement('form');
  element.innerHTML = html;
  return element;
};

describe('showsRequiredHint (N-13)', () => {
  it('shows the hint when only some fields are required', () => {
    expect(showsRequiredHint(form('<input required><input>'))).toBe(true);
  });

  it('counts aria-required controls and radio groups', () => {
    expect(showsRequiredHint(form('<div role="radiogroup" aria-required="true"></div><textarea></textarea>'))).toBe(true);
  });

  it('hides the hint when every field is required', () => {
    expect(showsRequiredHint(form('<input required><select required></select>'))).toBe(false);
  });

  it('hides the hint without required fields', () => {
    expect(showsRequiredHint(form('<input><textarea></textarea>'))).toBe(false);
  });

  it('ignores disabled, read-only, hidden and checkbox fields', () => {
    expect(showsRequiredHint(form('<input required><input disabled><input readonly><input type="hidden"><input type="checkbox">'))).toBe(false);
    expect(showsRequiredHint(form('<input required disabled><input>'))).toBe(false);
  });
});
