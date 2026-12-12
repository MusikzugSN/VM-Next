import { dayMonthInput, euroInput, parseDayMonth, parseEuroCents } from './rule-input';

describe('rule input helpers', () => {
  it.each([
    ['66', 6600],
    ['66,5', 6650],
    ['66,50 €', 6650],
    ['1.234,05', 123405],
    ['0', 0],
    ['', null],
  ])('reads the fee %s as %s cents', (text, cents) => {
    expect(parseEuroCents(text)).toEqual({ ok: true, value: cents });
  });

  it.each(['-5', '66,505', 'abc', '1.23,00'])('rejects the fee %s', (text) => {
    expect(parseEuroCents(text).ok).toBe(false);
  });

  it('writes cents back without needless decimals', () => {
    expect(euroInput(6600)).toBe('66');
    expect(euroInput(6605)).toBe('66,05');
    expect(euroInput(null)).toBe('');
  });

  it('reads and writes day and month', () => {
    expect(parseDayMonth('01.01.')).toEqual({ ok: true, value: '01-01' });
    expect(parseDayMonth('1.7')).toEqual({ ok: true, value: '07-01' });
    expect(parseDayMonth('')).toEqual({ ok: true, value: null });
    expect(parseDayMonth('30.02.').ok).toBe(false);
    expect(parseDayMonth('1.13.').ok).toBe(false);
    expect(dayMonthInput('07-01')).toBe('01.07.');
  });
});
