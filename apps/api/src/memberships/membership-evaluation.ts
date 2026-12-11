import {
  ageOn,
  limitBreaches,
  occupancyOf,
  outgrowsModel,
  proofValidOn,
  referenceDayFor,
  roleOn,
  type MembershipModel,
  type MembershipModelRef,
  type MembershipRole,
  type OccupancyInfo,
  type StatuteContent,
  type TrainingProof,
  type YearEndAction,
  type YearEndCase,
  type YearEndKind,
} from '@vm-web/shared';
import type { MembershipRecord, ModelPeriod, PersonEntry } from './memberships.repository';

export function activeOn(entry: Pick<PersonEntry, 'validFrom' | 'validTo'>, date: string): boolean {
  return entry.validFrom <= date && (entry.validTo === null || entry.validTo >= date);
}

export function statusAt(record: MembershipRecord, memberId: string, date: string): string | null {
  const periods = record.statuses.get(memberId) ?? [];
  return [...periods].reverse().find((p) => p.validFrom <= date)?.statusKey ?? null;
}

export function personsAt(record: MembershipRecord, date: string, exitedKey: string): PersonEntry[] {
  return record.persons.filter((p) => activeOn(p, date) && statusAt(record, p.memberId, date) !== exitedKey);
}

export function personsFrom(record: MembershipRecord, date: string, exitedKey: string): PersonEntry[] {
  return record.persons.filter((p) => (p.validTo === null || p.validTo >= date) && statusAt(record, p.memberId, p.validFrom > date ? p.validFrom : date) !== exitedKey);
}

export function modelAt(record: Pick<MembershipRecord, 'models'>, date: string): ModelPeriod | undefined {
  return record.models.find((m) => m.validFrom <= date && (m.validTo === null || m.validTo >= date)) ?? (date < (record.models[0]?.validFrom ?? '') ? record.models[0] : record.models.at(-1));
}

export function proofOf(person: Pick<PersonEntry, 'proofOn' | 'proofUntil'>): TrainingProof | null {
  return person.proofOn && person.proofUntil ? { provedOn: person.proofOn, until: person.proofUntil } : null;
}

export function roleAt(person: PersonEntry, referenceDay: string, content: StatuteContent): MembershipRole {
  return roleOn(person.birthDate, referenceDay, content.ageLimits, proofOf(person));
}

export function modelRef(content: StatuteContent, key: string): MembershipModelRef {
  const model = content.models.find((m) => m.key === key);
  return {
    key,
    name: model?.name ?? key,
    annualFeeCents: model?.annualFeeCents ?? null,
    feeIsMinimum: model?.feeIsMinimum ?? false,
    isGroup: !!model?.group,
    maxAdults: model?.group?.maxAdults ?? null,
    maxChildren: model?.group?.maxChildren ?? null,
  };
}

export function modelRefs(content: StatuteContent): MembershipModelRef[] {
  return content.models.map((m) => modelRef(content, m.key));
}

export function occupancyAt(persons: readonly PersonEntry[], date: string, content: StatuteContent, modelKey: string | undefined, overridden: boolean): OccupancyInfo {
  const referenceDay = referenceDayFor(date, content.ageLimits.referenceDate);
  const counts = occupancyOf(persons.map((p) => roleAt(p, referenceDay, content)));
  const model = content.models.find((m) => m.key === modelKey);
  return {
    referenceDay,
    ...counts,
    maxAdults: model?.group?.maxAdults ?? null,
    maxChildren: model?.group?.maxChildren ?? null,
    breaches: model && !overridden ? limitBreaches(model, counts) : [],
  };
}

export function exceedsAt(record: MembershipRecord, date: string, content: StatuteContent, exitedKey: string, options: { ignoreOverride: boolean }): boolean {
  const overridden = !options.ignoreOverride && !!record.overrideReason;
  const model = modelAt(record, date);
  return occupancyAt(personsFrom(record, date, exitedKey), date, content, model?.modelKey, overridden).breaches.length > 0;
}

export function ownModelFor(content: StatuteContent, from: MembershipModel | undefined): MembershipModel | undefined {
  const successor = from?.successorKey ? content.models.find((m) => m.key === from.successorKey) : undefined;
  return successor ?? content.models.find((m) => !m.group);
}

export function currentContext<C extends YearEndContext>(ctx: C): C {
  return { ...ctx, referenceDay: ctx.today, next: ctx.now, current: true };
}

export function violationCases(record: MembershipRecord, ctx: YearEndContext & { active: boolean }): YearEndCase[] {
  const current = yearEndCases(record, currentContext(ctx));
  if (!ctx.active) return current;
  const key = (c: YearEndCase) => `${c.kind}.${c.membership.id}.${c.person?.id ?? '-'}`;
  const known = new Set(current.map(key));
  return [...current, ...yearEndCases(record, ctx).filter((c) => !known.has(key(c)))];
}

export function caseId(kind: YearEndKind, membershipId: string, entryId: string | null, referenceDay: string): string {
  return `${kind}.${membershipId}.${entryId ?? '-'}.${referenceDay}`;
}

export interface YearEndContext {
  today: string;
  referenceDay: string;
  now: StatuteContent;
  next: StatuteContent;
  exitedKey: string;
  current?: boolean;
}

function fullName(p: Pick<PersonEntry, 'firstName' | 'lastName'>): string {
  return `${p.firstName} ${p.lastName}`;
}

function action(action: YearEndAction, model?: MembershipModel): YearEndCase['actions'][number] {
  return { action, modelKey: model?.key ?? null, modelName: model?.name ?? null, feeCents: model?.annualFeeCents ?? null };
}

export function yearEndCases(record: MembershipRecord, ctx: YearEndContext): YearEndCase[] {
  const S = ctx.referenceDay;
  const atS = personsAt(record, S, ctx.exitedKey);
  if (atS.length === 0) return [];
  const nowRef = referenceDayFor(ctx.today, ctx.now.ageLimits.referenceDate);
  const nowKey = modelAt(record, ctx.today)?.modelKey;
  const nextKey = modelAt(record, S)?.modelKey ?? '';
  const modelNow = ctx.now.models.find((m) => m.key === nowKey);
  const modelS = ctx.next.models.find((m) => m.key === nextKey);
  const visible = record.persons.filter((p) => p.readable && (activeOn(p, ctx.today) || activeOn(p, S)));
  const shown = [...new Map(visible.map((p) => [p.memberId, p])).values()];
  const hidden = new Set(record.persons.filter((p) => !p.readable && (activeOn(p, ctx.today) || activeOn(p, S))).map((p) => p.memberId)).size;
  const feeBefore = modelNow?.annualFeeCents ?? null;
  const make = (kind: YearEndKind, person: PersonEntry | null, values: YearEndCase['values'], actions: YearEndCase['actions'], feeAfter: number | null = null): YearEndCase => ({
    id: caseId(kind, record.id, person?.entryId ?? null, S),
    kind,
    referenceDay: S,
    current: !!ctx.current,
    membership: { id: record.id, isGroup: !!modelS?.group, names: shown.map(fullName), hiddenCount: hidden },
    person: person?.readable ? { id: person.memberId, name: fullName(person) } : null,
    values,
    feeBeforeCents: feeBefore,
    feeAfterCents: feeAfter,
    actions: person && !person.writable ? actions.filter((a) => a.action === 'switch-model') : actions,
  });

  if (!modelS) return [make('model-removed', null, { model: nextKey }, [])];

  const ageDay = referenceDayFor(S, ctx.next.ageLimits.referenceDate);
  const ageAt = (p: PersonEntry) => (p.birthDate ? ageOn(p.birthDate, ageDay) : null);
  const cases: YearEndCase[] = [];
  const successor = modelS.successorKey ? ctx.next.models.find((m) => m.key === modelS.successorKey) : undefined;

  if (!modelS.group) {
    for (const person of atS) {
      if (!outgrowsModel(modelS, person.birthDate, ageDay)) continue;
      cases.push(make('model-outgrown', person, { model: modelS.name, age: ageAt(person), successor: successor?.name ?? null }, successor ? [action('switch-model', successor)] : [], successor?.annualFeeCents ?? null));
    }
    return cases;
  }

  if (atS.length === 1) {
    cases.push(make('single-remaining', atS[0], { model: modelS.name }, successor ? [action('switch-model', successor)] : [], successor?.annualFeeCents ?? null));
  }

  const occupancy = occupancyAt(atS, S, ctx.next, nextKey, !!record.overrideReason);
  const own = ownModelFor(ctx.next, modelS);
  const values = (p: PersonEntry | null) => ({ adults: occupancy.adults, maxAdults: occupancy.maxAdults, children: occupancy.children, maxChildren: occupancy.maxChildren, age: p ? ageAt(p) : null });
  const changers = occupancy.breaches.length && !ctx.current ? atS.filter((p) => roleAt(p, nowRef, ctx.now) !== 'adult' && roleAt(p, S, ctx.next) === 'adult') : [];
  for (const person of changers) {
    const age = ageAt(person);
    const actions: YearEndCase['actions'] = [];
    if (age !== null && age < ctx.next.ageLimits.trainingUntil) actions.push(action(proofValidOn(proofOf(person), ctx.today) ? 'proof-recorded' : 'training-exception'));
    if (own) actions.push(action('own-membership', own));
    cases.push(make('limit-exceeded', person, values(person), actions));
  }
  if (occupancy.breaches.length && changers.length === 0) cases.push(make('limit-exceeded', null, values(null), []));

  for (const person of atS) {
    if (changers.includes(person)) continue;
    const proof = proofOf(person);
    const age = ageAt(person);
    if (!proofValidOn(proof, ctx.today) || proofValidOn(proof, S) || age === null) continue;
    if (age < ctx.next.ageLimits.childUntil || age >= ctx.next.ageLimits.trainingUntil) continue;
    cases.push(make('proof-expiring', person, { until: proof?.until ?? null, age }, [action('proof-recorded'), ...(own ? [action('own-membership', own)] : [])]));
  }
  return cases;
}
