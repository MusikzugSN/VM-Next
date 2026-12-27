import { amountInWords } from './amount-in-words';

describe('amountInWords (BU-18)', () => {
  it.each([
    [0, 'null Euro'],
    [1, 'null Euro und ein Cent'],
    [100, 'ein Euro'],
    [1_201, 'zwölf Euro und ein Cent'],
    [1_616, 'sechzehn Euro und sechzehn Cent'],
    [1_717, 'siebzehn Euro und siebzehn Cent'],
    [2_100, 'einundzwanzig Euro'],
    [3_030, 'dreißig Euro und dreißig Cent'],
    [6_150, 'einundsechzig Euro und fünfzig Cent'],
    [7_677, 'sechsundsiebzig Euro und siebenundsiebzig Cent'],
    [10_000, 'einhundert Euro'],
    [10_100, 'einhundertein Euro'],
    [99_999, 'neunhundertneunundneunzig Euro und neunundneunzig Cent'],
    [100_000, 'eintausend Euro'],
    [100_100, 'eintausendein Euro'],
    [132_200, 'eintausenddreihundertzweiundzwanzig Euro'],
    [2_100_000, 'einundzwanzigtausend Euro'],
    [10_100_000, 'einhunderteintausend Euro'],
    [100_000_000, 'eine Million Euro'],
    [250_000_100, 'zwei Millionen fünfhunderttausendein Euro'],
    [100_200_300_000, 'eine Milliarde zwei Millionen dreitausend Euro'],
  ])('%i cents are "%s"', (cents, words) => {
    expect(amountInWords(cents)).toBe(words);
  });

  it('refuses negative and broken amounts', () => {
    expect(() => amountInWords(-1)).toThrow(RangeError);
    expect(() => amountInWords(1.5)).toThrow(RangeError);
  });
});
