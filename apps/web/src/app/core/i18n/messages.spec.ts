import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Json = { [key: string]: Json | string };

const TRANSLATE_ROOT = join(__dirname, '../../../../public/translate/de-DE');

function entries(tree: Json, prefix: string): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? [[path, value] as [string, string]] : entries(value, path);
  });
}

const texts = readdirSync(TRANSLATE_ROOT).flatMap((file) => {
  const tree = JSON.parse(readFileSync(join(TRANSLATE_ROOT, file), 'utf8')) as Json;
  return entries(tree, file === 'global.json' ? '' : file.split('.')[0]);
});

const FILLER = /\b(bitte|leider|einfach|eigentlich|erfolgreich\w*|gerade|schiefgelaufen)\b/i;
const LABELS = new Set(['members.audit.deleted', 'members.forms.entry.choices.empty']);
const MESSAGE = /(^errors\.(?!.*title$)|^validation\.|\.(saved|deleted|copied|empty)$)/;

const PARTICIPLE_END = /(?<=\s|^)(angelegt|gelöscht|gespeichert|entfernt|archiviert|hinzugefügt|kopiert|umbenannt|gesendet|verschickt|übernommen|zurückgesetzt)\.$/;
const FINITE_VERB = /\b(ist|sind|wurde|wurden|hat|haben|wird|werden|bleibt|bleiben)\b/;

export function hasFiniteVerb(text: string): boolean {
  return !PARTICIPLE_END.test(text) || FINITE_VERB.test(text);
}

export function isSentence(text: string): boolean {
  const plain = text.replace(/\{\{[^}]+\}\}/g, 'X').trim();
  return /[.!?]$/.test(plain) && plain.split(/\s+/).length >= 3 && !plain.includes(' – ');
}

describe('messages de-DE (U-06, U-07, U-08)', () => {
  it('uses no filler words', () => {
    expect(texts.filter(([, text]) => FILLER.test(text)).map(([key, text]) => `${key}: ${text}`)).toEqual([]);
  });

  it('writes errors, field errors, success messages and empty states as whole sentences', () => {
    expect(texts.filter(([key, text]) => MESSAGE.test(key) && !LABELS.has(key) && !isSentence(text)).map(([key, text]) => `${key}: ${text}`)).toEqual([]);
  });

  it('writes confirmations with a finite verb, not as „Tag „X“ angelegt.“', () => {
    expect(texts.filter(([, text]) => !hasFiniteVerb(text)).map(([key, text]) => `${key}: ${text}`)).toEqual([]);
  });
});

describe('hasFiniteVerb', () => {
  it('rejects a noun and a participle without auxiliary', () => {
    expect(hasFiniteVerb('Tag „{{ name }}“ angelegt.')).toBe(false);
    expect(hasFiniteVerb('Der Tag „{{ name }}“ ist angelegt.')).toBe(true);
    expect(hasFiniteVerb('Name des Tags')).toBe(true);
  });
});

describe('isSentence', () => {
  it('needs a verb-sized sentence with a final stop and no dash fragment', () => {
    expect(isSentence('Das Feld ist gespeichert.')).toBe(true);
    expect(isSentence('„{{ title }}“ ist gelöscht.')).toBe(true);
    expect(isSentence('Feld gespeichert.')).toBe(false);
    expect(isSentence('Ungültiger Wert')).toBe(false);
    expect(isSentence('Neue Vorlage – prüfen.')).toBe(false);
  });
});
