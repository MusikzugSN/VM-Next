import { AUDIT_TEXT_KEYS, describeAudit } from '@vm-web/shared';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AUDIT_EXPORT_TEXTS } from './audit-export-texts';

const SOURCES = join(__dirname, '..');
const NO_LABELS = { statuses: {}, exitReasons: {}, models: {}, honors: {}, qualifications: {}, consents: {} };
const sources = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
  .map((file) => readFileSync(join(SOURCES, file), 'utf8'));

describe('audit texts (V-25)', () => {
  it.each(['blocks', 'fields', 'subjects', 'words'] as const)('cover all %s', (group) => {
    expect(Object.keys(AUDIT_EXPORT_TEXTS[group]).sort()).toEqual([...AUDIT_TEXT_KEYS[group]].sort());
  });

  it('know every block the API records', () => {
    const blocks = sources.flatMap((source) => [
      ...[...source.matchAll(/_AUDIT_BLOCK = '([^']+)'/g)].map((m) => m[1]),
      ...[...source.matchAll(/\bAudit(?:Member)?\('\w+', '([^']+)'/g)].map((m) => m[1]),
    ]);
    expect(blocks.length).toBeGreaterThan(20);
    expect(blocks.filter((block) => !(block in AUDIT_EXPORT_TEXTS.blocks))).toEqual([]);
  });

  it('know every field the API records by name', () => {
    const settings = /\$\{(?:typeId|before\.name|result\.before\.name)\}\.(?:text|archived)$/;
    const fields = sources
      .flatMap((source) => [...source.matchAll(/audit\.change\(\{\s*field: (['"`])(.+?)\1/g)].map((m) => m[2]))
      .filter((field) => !settings.test(field))
      .map((field) => field.replace(/\$\{\w*[yY]ear\}/g, '2026').replace(/\$\{[^}]+\}/g, 'X'));
    expect(fields.length).toBeGreaterThan(20);
    expect(fields.filter((field) => !describeAudit({ block: 'member', field, oldValue: null, newValue: null }, NO_LABELS, AUDIT_EXPORT_TEXTS).known)).toEqual([]);
  });
});
