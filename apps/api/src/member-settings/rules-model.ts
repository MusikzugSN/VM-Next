import {
  addDays,
  honorRulesContentSchema,
  isSingleRuleKind,
  RULE_DATA_SCHEMAS,
  RULE_SINCE_ALWAYS,
  ruleVersionAt,
  statuteContentSchema,
  type HonorRule,
  type HonorRulesContent,
  type RuleItem,
  type RuleKind,
  type RuleVersionState,
  type SaveRuleBody,
  type StatuteContent,
} from '@vm-web/shared';
import type { RulePlan, RuleRow } from './rules.repository';

export type RulePlanError = 'not-found' | 'order' | 'not-planned';

export function versionState(row: Pick<RuleRow, 'validFrom' | 'validTo'>, today: string): RuleVersionState {
  if (row.validFrom > today) return 'planned';
  if (row.validTo !== null && row.validTo < today) return 'past';
  return 'current';
}

function parsed<K extends RuleKind>(kind: K, data: unknown) {
  return RULE_DATA_SCHEMAS[kind].parse(data);
}

function keysInOrder(rows: readonly RuleRow[], kind: RuleKind): string[] {
  return [...new Set(rows.filter((r) => r.kind === kind).map((r) => r.key))];
}

function rowsOf(rows: readonly RuleRow[], kind: RuleKind, key: string): RuleRow[] {
  return rows.filter((r) => r.kind === kind && r.key === key).sort((a, b) => a.validFrom.localeCompare(b.validFrom));
}

function listAt<K extends RuleKind>(rows: readonly RuleRow[], kind: K, date: string) {
  return keysInOrder(rows, kind).flatMap((key) => {
    const version = ruleVersionAt(rowsOf(rows, kind, key), date);
    return version ? [{ key, ...(parsed(kind, version.data) as object) }] : [];
  });
}

function singleAt<K extends RuleKind>(rows: readonly RuleRow[], kind: K, date: string, fallback: unknown) {
  const version = ruleVersionAt(rowsOf(rows, kind, kind), date);
  return version ? parsed(kind, version.data) : fallback;
}

export function assembleStatute(rows: readonly RuleRow[], date: string, defaults: StatuteContent): StatuteContent {
  const has = (kind: RuleKind) => rows.some((r) => r.kind === kind);
  return {
    models: has('model') ? (listAt(rows, 'model', date) as StatuteContent['models']) : defaults.models,
    statuses: has('status') ? (listAt(rows, 'status', date) as StatuteContent['statuses']) : defaults.statuses,
    exitReasons: has('exit-reason') ? (listAt(rows, 'exit-reason', date) as StatuteContent['exitReasons']) : defaults.exitReasons,
    notice: singleAt(rows, 'notice', date, defaults.notice) as StatuteContent['notice'],
    ageLimits: singleAt(rows, 'age-limits', date, defaults.ageLimits) as StatuteContent['ageLimits'],
    voting: singleAt(rows, 'voting', date, defaults.voting) as StatuteContent['voting'],
    federation: singleAt(rows, 'federation', date, defaults.federation) as StatuteContent['federation'],
    links: singleAt(rows, 'links', date, defaults.links) as StatuteContent['links'],
  };
}

export function assembleHonorRules(rows: readonly RuleRow[], date: string, defaults: HonorRulesContent): HonorRulesContent {
  if (!rows.some((r) => r.kind === 'honor-rule')) return defaults;
  return { rules: listAt(rows, 'honor-rule', date) as HonorRule[] };
}

export function boundaries(rows: readonly RuleRow[], today: string): string[] {
  const dates = new Set<string>([RULE_SINCE_ALWAYS, today]);
  for (const r of rows) {
    dates.add(r.validFrom);
    if (r.validTo !== null) dates.add(addDays(r.validTo, 1));
  }
  return [...dates].sort();
}

export function overlaps(rows: readonly RuleRow[]): boolean {
  const groups = new Map<string, RuleRow[]>();
  for (const r of rows) groups.set(`${r.kind}/${r.key}`, [...(groups.get(`${r.kind}/${r.key}`) ?? []), r]);
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    for (let i = 0; i < sorted.length; i++) {
      const v = sorted[i];
      if (v.validTo !== null && v.validTo < v.validFrom) return true;
      const next = sorted[i + 1];
      if (next && (v.validTo === null || v.validTo >= next.validFrom)) return true;
    }
  }
  return false;
}

export function statuteValid(rows: readonly RuleRow[], today: string, defaults: StatuteContent): boolean {
  return boundaries(rows, today).every((d) => statuteContentSchema.safeParse(assembleStatute(rows, d, defaults)).success);
}

export function honorRulesValid(rows: readonly RuleRow[], today: string, defaults: HonorRulesContent): boolean {
  return boundaries(rows, today).every((d) => honorRulesContentSchema.safeParse(assembleHonorRules(rows, d, defaults)).success);
}

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };

export function newRuleKey(kind: RuleKind, name: string | null, taken: readonly string[]): string {
  const slug =
    (name ?? '')
      .toLowerCase()
      .replace(/[äöüß]/g, (c) => UMLAUTS[c])
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .join('-')
      .slice(0, 32) || kind;
  let key = slug;
  for (let n = 2; taken.includes(key); n++) key = `${slug}-${n}`;
  return key;
}

function nameOf(body: SaveRuleBody): string | null {
  return 'name' in body.data && typeof body.data.name === 'string' ? body.data.name : null;
}

export function planSave(rows: readonly RuleRow[], body: SaveRuleBody, newId: string): RulePlan | RulePlanError {
  if (body.mode === 'correct') {
    const version = rows.find((r) => r.id === body.versionId && r.kind === body.kind);
    if (!version) return 'not-found';
    return { insert: [], update: [{ ...version, validFrom: body.validFrom, validTo: body.validTo, data: body.data }], remove: [] };
  }
  const key = isSingleRuleKind(body.kind) ? body.kind : (body.key ?? newRuleKey(body.kind, nameOf(body), keysInOrder(rows, body.kind)));
  if (!isSingleRuleKind(body.kind) && body.key !== null && !rows.some((r) => r.kind === body.kind && r.key === body.key)) return 'not-found';
  const existing = rowsOf(rows, body.kind, key);
  const latest = existing[existing.length - 1];
  const insert: RuleRow = { id: newId, kind: body.kind, key, validFrom: body.validFrom, validTo: body.validTo, data: body.data };
  if (!latest) return { insert: [insert], update: [], remove: [] };
  if (body.validFrom <= latest.validFrom) return 'order';
  const endsLatest = latest.validTo === null || latest.validTo >= body.validFrom;
  return { insert: [insert], update: endsLatest ? [{ ...latest, validTo: addDays(body.validFrom, -1) }] : [], remove: [] };
}

export function planDelete(rows: readonly RuleRow[], versionId: string, today: string): RulePlan | RulePlanError {
  const version = rows.find((r) => r.id === versionId);
  if (!version) return 'not-found';
  if (version.validFrom <= today) return 'not-planned';
  const previous = rowsOf(rows, version.kind, version.key)
    .filter((r) => r.validFrom < version.validFrom)
    .pop();
  const reopen = previous && previous.validTo === addDays(version.validFrom, -1) ? [{ ...previous, validTo: version.validTo }] : [];
  return { insert: [], update: reopen, remove: [versionId] };
}

export function ruleItems(rows: readonly RuleRow[], today: string): RuleItem[] {
  const seen = new Set<string>();
  const items: RuleItem[] = [];
  for (const row of rows) {
    const id = `${row.kind}/${row.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const versions = rowsOf(rows, row.kind, row.key).map((v) => ({ id: v.id, validFrom: v.validFrom, validTo: v.validTo, state: versionState(v, today), data: parsed(v.kind, v.data) }));
    items.push({ kind: row.kind, key: row.key, versions } as RuleItem);
  }
  return items;
}

export function seedRows(content: StatuteContent, honors: HonorRulesContent, id: () => string): { statute: RuleRow[]; honors: RuleRow[] } {
  const row = (kind: RuleKind, key: string, data: unknown): RuleRow => ({ id: id(), kind, key, validFrom: RULE_SINCE_ALWAYS, validTo: null, data });
  const strip = <T extends { key: string }>({ key, ...rest }: T) => ({ key, rest });
  const list = (kind: RuleKind, items: readonly { key: string }[]) => items.map((item) => strip(item)).map(({ key, rest }) => row(kind, key, rest));
  return {
    statute: [
      ...list('model', content.models),
      ...list('status', content.statuses),
      ...list('exit-reason', content.exitReasons),
      row('notice', 'notice', content.notice),
      row('age-limits', 'age-limits', content.ageLimits),
      row('voting', 'voting', content.voting),
      row('federation', 'federation', content.federation),
      row('links', 'links', content.links),
    ],
    honors: list('honor-rule', honors.rules),
  };
}
