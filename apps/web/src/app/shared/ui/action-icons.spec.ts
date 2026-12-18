import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { ACTION_ICONS, BUTTON_ICONS, expectedActionIcon, forbiddenActionName } from './action-icons';

type Json = { [key: string]: Json | string };

function workspaceRoot(): string {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'nx.json'))) dir = dirname(dir);
  return dir;
}

const WEB_ROOT = join(workspaceRoot(), 'apps/web');
const APP_ROOT = join(WEB_ROOT, 'src/app');
const TRANSLATE_ROOT = join(WEB_ROOT, 'public/translate/de-DE');

function flatten(tree: Json, prefix: string, into: Map<string, string>): Map<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') into.set(path, value);
    else if (typeof value['other'] === 'string') into.set(path, value['other']);
    else flatten(value, path, into);
  }
  return into;
}

function texts(): Map<string, string> {
  const all = new Map<string, string>();
  for (const name of readdirSync(TRANSLATE_ROOT)) {
    const tree = JSON.parse(readFileSync(join(TRANSLATE_ROOT, name), 'utf8')) as Json;
    flatten(tree, name === 'global.json' ? '' : name.replace('.scope.json', ''), all);
  }
  return all;
}

function templates(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return templates(path);
    return name.endsWith('.html') && !name.endsWith('.spec.html') ? [path] : [];
  });
}

export interface ActionElement {
  where: string;
  tag: string;
  styled: boolean;
  menuLink: boolean;
  icons: string[];
  label: string;
}

const OPEN = /<(button|a)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const STYLED = /\b(vm-button|vm-icon-button|vm-menu-item|z-menu-item)\b/;

function actionElements(): ActionElement[] {
  const labels = texts();
  const result: ActionElement[] = [];
  for (const file of templates(APP_ROOT)) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(OPEN)) {
      const [, tag, attrs] = match;
      const end = source.indexOf(`</${tag}>`, match.index + match[0].length);
      const inner = source.slice(match.index + match[0].length, end);
      const icons = [...inner.matchAll(/lucide[A-Z][A-Za-z0-9]*/g)].map(([name]) => name);
      const styled = STYLED.test(attrs);
      if (!styled && icons.length === 0) continue;
      const keys = [...inner.matchAll(/'([\w.-]+)'\s*\|\s*(?:transloco|tPlural)/g)].map(([, key]) => key);
      const ariaKeys = [...attrs.matchAll(/aria-label\]="'([\w.-]+)'/g)].map(([, key]) => key);
      const key = keys[0] ?? ariaKeys[0];
      result.push({
        where: `${relative(WEB_ROOT, file)}:${source.slice(0, match.index).split('\n').length}`,
        tag,
        styled,
        menuLink: tag === 'a' && /\bvm-menu-item\b/.test(attrs),
        icons,
        label: key ? (labels.get(key) ?? key) : '',
      });
    }
  }
  return result;
}

describe('action icons (U-01)', () => {
  const elements = actionElements();

  it('finds the buttons of the app', () => {
    expect(elements.length).toBeGreaterThan(300);
  });

  it('uses only icons from the catalog on buttons and menu entries', () => {
    const outside = elements.filter((el) => (el.styled && !el.menuLink) || el.tag === 'button').flatMap((el) => el.icons.filter((icon) => !BUTTON_ICONS.has(icon)).map((icon) => `${el.where} ${icon} „${el.label}“`));
    expect(outside).toEqual([]);
  });

  it('gives every action the icon of the catalog, or none where the catalog has none', () => {
    const wrong = elements.flatMap((el) => {
      const expected = expectedActionIcon(el.label);
      if (expected === undefined) return [];
      if (expected === null) return el.icons.length > 0 ? [`${el.where} „${el.label}“ ohne Icon, hat ${el.icons.join(', ')}`] : [];
      return el.icons.includes(expected) ? [] : [`${el.where} „${el.label}“ braucht ${expected}, hat ${el.icons.join(', ') || 'keins'}`];
    });
    expect(wrong).toEqual([]);
  });

  it('keeps trash-2 for deleting', () => {
    const misused = elements.filter((el) => el.icons.includes(ACTION_ICONS.delete) && expectedActionIcon(el.label) !== ACTION_ICONS.delete).map((el) => `${el.where} „${el.label}“`);
    expect(misused).toEqual([]);
  });

  it('names actions as the catalog does', () => {
    const named = elements.filter((el) => forbiddenActionName(el.label)).map((el) => `${el.where} „${el.label}“`);
    expect(named).toEqual([]);
  });
});

describe('forbiddenActionName', () => {
  it('rejects names the catalog replaces', () => {
    for (const label of ['Umbenennen', 'Exportieren', 'Ehrung eintragen', 'Nachweis erfassen', 'Zustimmen', 'Nicht jetzt', 'Zugang sperren', 'Erneut prüfen', 'Als ZIP', 'XLSX', 'Absenden', 'Annehmen & weiter']) {
      expect(forbiddenActionName(label), label).toBe(true);
    }
  });

  it('accepts the names of the catalog and its special actions', () => {
    for (const label of ['„{{ name }}“ bearbeiten', 'Herunterladen', 'Ehrung hinzufügen', 'Annehmen', 'Später', 'Konto sperren', 'Erneut versuchen', 'Senden', 'Austritt erfassen', 'Besetzungs-Vorlage übernehmen']) {
      expect(forbiddenActionName(label), label).toBe(false);
    }
  });
});

describe('expectedActionIcon', () => {
  it('reads the action from the end of the label', () => {
    expect(expectedActionIcon('„{{ name }}“ löschen')).toBe(ACTION_ICONS.delete);
    expect(expectedActionIcon('Stück aus der Mappe entfernen')).toBe(ACTION_ICONS.remove);
    expect(expectedActionIcon('Konto entsperren')).toBe(ACTION_ICONS.unlock);
    expect(expectedActionIcon('Konto sperren')).toBe(ACTION_ICONS.lock);
    expect(expectedActionIcon('Umwandeln abbrechen')).toBe(ACTION_ICONS.stop);
    expect(expectedActionIcon('An {{ count }} senden')).toBe(ACTION_ICONS.send);
  });

  it('knows the actions without icon and leaves unknown labels alone', () => {
    expect(expectedActionIcon('Abbrechen')).toBeNull();
    expect(expectedActionIcon('Als Vorlage speichern')).toBeNull();
    expect(expectedActionIcon('Status ändern')).toBeUndefined();
  });
});
