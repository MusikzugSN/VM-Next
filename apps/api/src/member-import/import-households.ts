import { isMinorOn } from '@vm-web/shared';
import type { EvaluatedRow, ImportContext } from './import-rows';

const NAME_PARTICLES = new Set(['von', 'vom', 'van', 'vor', 'der', 'den', 'dem', 'des', 'del', 'della', 'dos', 'das', 'zum', 'zur', 'ter', 'ten', 'und', 'auf', 'aus', 'bin', 'ben', 'ibn', 'les', 'los', 'las', 'mac']);

type Person = EvaluatedRow & { data: NonNullable<EvaluatedRow['data']> };

const norm = (value: string) => value.trim().toLocaleLowerCase('de').replace(/\s+/g, ' ');

function nameParts(person: Person): string[] {
  const all = norm(person.data.fields.lastName).split(/[\s-]+/);
  const significant = all.filter((part) => part.length > 2 && !NAME_PARTICLES.has(part));
  return significant.length ? significant : [all.join(' ')];
}

function sharesName(a: Person, b: Person): boolean {
  const parts = nameParts(b);
  return nameParts(a).some((part) => parts.includes(part));
}

function byName(household: readonly Person[]): Person[][] {
  const groups: Person[][] = [];
  for (const person of household) {
    const related = groups.filter((group) => group.some((other) => sharesName(person, other)));
    for (const group of related) groups.splice(groups.indexOf(group), 1);
    groups.push([...related.flat(), person]);
  }
  return groups;
}

function households(rows: readonly EvaluatedRow[]): Map<string, Person[]> {
  const result = new Map<string, Person[]>();
  for (const row of rows) {
    const fields = row.data?.fields;
    if (row.state !== 'ok' || !fields?.street || !fields.postalCode || !fields.city) continue;
    const key = `${norm(fields.street)}|${norm(fields.postalCode)}|${norm(fields.city)}`;
    result.set(key, [...(result.get(key) ?? []), row as Person]);
  }
  return result;
}

function assign(key: string, kind: 'family' | 'same-address', group: readonly Person[]): void {
  if (group.length < 2) return;
  for (const row of group) {
    row.familyKey = key;
    row.familyKind = kind;
  }
}

function suggestFamilies(key: string, household: readonly Person[]): void {
  const groups = byName(household);
  const families = groups.filter((group) => group.length > 1);
  if (groups.length === 1) return assign(key, 'family', household);
  if (families.length < 2) return assign(key, 'same-address', household);
  for (const family of families) assign(`${key}|${norm(family[0].data.fields.lastName)}`, 'family', family);
  assign(
    key,
    'same-address',
    groups.filter((group) => group.length === 1).flat(),
  );
}

function suggestGuardians(household: readonly Person[], context: ImportContext): void {
  for (const child of household) {
    if (!isMinorOn(child.data.fields.birthDate, context.today) || child.data.guardian) continue;
    const adults = household.filter((other) => other !== child && other.data.fields.birthDate && !isMinorOn(other.data.fields.birthDate, context.today) && sharesName(child, other));
    child.guardianCandidates = adults.map((adult) => adult.id);
    child.guardianRowIds = child.guardianCandidates.filter((id) => context.acceptedGuardians?.[child.id]?.includes(id));
    if (child.guardianRowIds.length) child.warnings = child.warnings.filter((w) => w.code !== 'guardian_missing' && w.code !== 'guardian_incomplete');
  }
}

export function suggestHouseholds(rows: readonly EvaluatedRow[], context: ImportContext): void {
  for (const [key, household] of households(rows)) {
    if (context.familyModelKey) suggestFamilies(key, household);
    suggestGuardians(household, context);
  }
}
