import { INSTRUMENT_WORDS, tokenize } from './voice-suggestion';

export interface ScoreCandidate {
  id: string;
  title: string;
}

const MIN_TOKEN_LENGTH = 3;

const IGNORED_WORDS = new Set([
  ...INSTRUMENT_WORDS,
  ...['stimme', 'stimmen', 'partitur', 'direktion'],
  ...['der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'und', 'von', 'vom', 'zum', 'zur', 'fur', 'mit', 'the', 'and', 'for'],
]);

const significantTokens = (text: string): Set<string> =>
  new Set(tokenize(text).filter((token) => token.length >= MIN_TOKEN_LENGTH && !IGNORED_WORDS.has(token)));

export function createScoreSuggester<T extends ScoreCandidate>(scores: readonly T[]): (fileName: string) => T | null {
  const candidates = scores
    .map((score) => ({ score, tokens: [...significantTokens(score.title)] }))
    .filter(({ tokens }) => tokens.length > 0)
    .map((candidate) => ({ ...candidate, weight: candidate.tokens.join('').length }));

  return (fileName) => {
    const inFileName = significantTokens(fileName);
    const matches = candidates.filter(({ tokens }) => tokens.every((token) => inFileName.has(token)));
    const weight = Math.max(0, ...matches.map((match) => match.weight));
    const best = matches.filter((match) => match.weight === weight);
    return best.length === 1 ? best[0].score : null;
  };
}
