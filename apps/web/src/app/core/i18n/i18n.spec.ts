import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

import { ALL_PERMISSIONS, loginErrorCodeSchema, problemCodeSchema } from '@vm-web/shared';

import { AVAILABLE_LANGS, translationFile } from './i18n';

function workspaceRoot(): string {
  let dir = process.cwd();
  while (!existsSync(join(dir, 'nx.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error('nx.json not found above ' + process.cwd());
    dir = parent;
  }
  return dir;
}

const WEB_ROOT = join(workspaceRoot(), 'apps/web');
const APP_ROOT = join(WEB_ROOT, 'src/app');
const TRANSLATE_ROOT = join(WEB_ROOT, 'public/translate');

type Json = { [key: string]: Json | string };

function readJson(file: string): Json {
  return JSON.parse(readFileSync(file, 'utf8')) as Json;
}

function has(tree: Json, key: string): boolean {
  let node: Json | string | undefined = tree;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return false;
    node = node[part];
  }
  if (typeof node === 'object' && node !== null) return typeof node['one'] === 'string' && typeof node['other'] === 'string';
  return typeof node === 'string';
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'shared' ? [] : sourceFiles(path);
    return /\.(ts|html)$/.test(name) && !name.endsWith('.spec.ts') ? [path] : [];
  });
}

function usedKeys(namespaces: readonly string[]): { key: string; file: string }[] {
  const pattern = new RegExp(`['"]((?:${namespaces.join('|')})(?:\\.[\\w-]+)+)['"]`, 'g');
  const result: { key: string; file: string }[] = [];
  for (const file of sourceFiles(APP_ROOT)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(pattern)) result.push({ key: match[1], file: relative(WEB_ROOT, file) });
  }
  return result;
}

function groupKeys(): string[] {
  return sourceFiles(APP_ROOT).flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/TranslateObject(?:<\w+>)?\('([\w.-]+)'/g)].map((match) => match[1]));
}

function hasGroup(tree: Json, key: string): boolean {
  const node = key.split('.').reduce<Json | string | undefined>((current, part) => (typeof current === 'object' ? current[part] : undefined), tree);
  return typeof node === 'object';
}

describe('translationFile', () => {
  it('maps the global translation and scopes to /translate/<lang>/', () => {
    expect(translationFile('de-DE')).toBe('/translate/de-DE/global.json');
    expect(translationFile('me/de-DE')).toBe('/translate/de-DE/me.scope.json');
  });
});

describe.each(AVAILABLE_LANGS)('translations %s', (lang) => {
  const dir = join(TRANSLATE_ROOT, lang);
  const global = readJson(join(dir, 'global.json'));
  const scopes = new Map(
    readdirSync(dir)
      .filter((name) => name.endsWith('.scope.json'))
      .map((name) => [name.replace('.scope.json', ''), readJson(join(dir, name))] as const),
  );

  it('has a text for every problem code of the API', () => {
    for (const code of [...problemCodeSchema.options, 'network-error', 'unknown']) {
      expect(has(global, `errors.${code}`), `errors.${code}`).toBe(true);
    }
  });

  it('has a text for every login error', () => {
    for (const code of loginErrorCodeSchema.options) {
      expect(has(global, `errors.login.${code}`), `errors.login.${code}`).toBe(true);
    }
  });

  it('has every key used in templates and code', () => {
    const groups = new Set(groupKeys());
    const permissions: readonly string[] = ALL_PERMISSIONS;
    const missing = usedKeys([...Object.keys(global), ...scopes.keys()]).filter(({ key }) => {
      if (permissions.includes(key)) return false;
      const [first, ...rest] = key.split('.');
      const scope = scopes.get(first);
      return !(scope && (has(scope, rest.join('.')) || (groups.has(key) && hasGroup(scope, rest.join('.'))))) && !has(global, key);
    });
    expect(missing).toEqual([]);
  });

  it('resolves every emptyKey of a list state', () => {
    const unresolved: { key: string; file: string }[] = [];
    for (const file of sourceFiles(APP_ROOT)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/emptyKey="([\w.-]+)"/g)) {
        const [first, ...rest] = match[1].split('.');
        const scope = scopes.get(first);
        if (!(scope && has(scope, rest.join('.'))) && !has(global, match[1])) unresolved.push({ key: match[1], file: relative(WEB_ROOT, file) });
      }
    }
    expect(unresolved).toEqual([]);
  });

  it('has a singular for every counted noun', () => {
    const counted = (tree: Json, path: string): string[] =>
      Object.entries(tree).flatMap(([key, value]) => {
        if (typeof value === 'string') return key !== 'one' && key !== 'other' && /\{\{ count \}\} \p{Lu}/u.test(value) ? [`${path}.${key}`] : [];
        return counted(value, `${path}.${key}`);
      });
    expect([['global', global] as const, ...scopes].flatMap(([name, tree]) => counted(tree, name))).toEqual([]);
  });
});
