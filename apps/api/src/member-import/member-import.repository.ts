import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, exists, gte, inArray, isNull, lt, lte, ne, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { auditEntries, clubMembershipMembers, clubMemberships, ensembles, formBatches, importRows, importRuns, memberConsents, memberRelations, members, memberSettings, type ImportMappingData } from '../db/schema';
import { lockSettings, SETTINGS_ID } from '../member-settings/member-number.repository';
import { memberFieldDefinitions, memberFieldValuesOf, writeMemberFieldValues } from '../member-settings/member-fields.repository';
import { keepGuardianAsPerson } from '../members/members.repository';
import { FIELD_TARGET_PREFIX, type ImportDefaults } from '@vm-web/shared';
import type { ExistingMember, StoredRow } from './import-rows';

export type ImportRunRow = typeof importRuns.$inferSelect;
export interface SavedImportMapping {
  columns: Record<string, string | null>;
  valueMapping: Record<string, Record<string, string | null>>;
}

export interface RollbackBlocker {
  runId: string;
  memberId: string;
  reason: 'edited' | 'guardian';
}

export type RollbackResult = { status: 'done' | 'not-committed' | 'expired' } | { status: 'blocked'; memberIds: string[] };

export const IMPORT_AUDIT_BLOCK = 'member-import';
const RESTORABLE = ['firstName', 'lastName', 'birthDate', 'gender', 'email', 'phone', 'mobile', 'street', 'postalCode', 'city', 'entryDate'] as const;

@Injectable()
export class MemberImportRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  createRun(run: { id: string; mode: 'create' | 'update'; fileName: string; columns: string[]; createdBy: string; createdByName: string }, rows: string[][]): Promise<void> {
    return this.db.transaction(async (tx) => {
      await tx.insert(importRuns).values(run);
      for (let i = 0; i < rows.length; i += 500) {
        await tx.insert(importRows).values(rows.slice(i, i + 500).map((raw, j) => ({ id: uuidv7(), runId: run.id, rowNumber: i + j + 2, raw })));
      }
    });
  }

  async run(runId: string): Promise<ImportRunRow | undefined> {
    const [row] = await this.db.select().from(importRuns).where(eq(importRuns.id, runId));
    return row;
  }

  async rows(runId: string): Promise<StoredRow[]> {
    const rows = await this.db.select().from(importRows).where(eq(importRows.runId, runId)).orderBy(asc(importRows.rowNumber));
    return rows.map((r) => ({ id: r.id, rowNumber: r.rowNumber, raw: r.raw, edits: r.edits, skipped: r.skipped === 1, included: r.included === 1 }));
  }

  async rowsWithMembers(runId: string) {
    return this.db.select({ id: importRows.id, memberId: importRows.memberId, previous: importRows.previous }).from(importRows).where(eq(importRows.runId, runId)).orderBy(asc(importRows.rowNumber));
  }

  async setMapping(runId: string, mapping: ImportMappingData): Promise<void> {
    await this.db.update(importRuns).set({ mapping, state: 'validated' }).where(and(eq(importRuns.id, runId), inArray(importRuns.state, ['uploaded', 'validated'])));
  }

  async setFamily(runId: string, key: string, accept: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [run] = await tx.select({ families: importRuns.families }).from(importRuns).where(eq(importRuns.id, runId)).for('update');
      await tx.update(importRuns).set({ families: { ...(run?.families ?? {}), [key]: accept } }).where(eq(importRuns.id, runId));
    });
  }

  async setGuardian(runId: string, childRowId: string, guardianRowId: string, accept: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [run] = await tx.select({ guardians: importRuns.guardians }).from(importRuns).where(eq(importRuns.id, runId)).for('update');
      const others = (run?.guardians?.[childRowId] ?? []).filter((id) => id !== guardianRowId);
      await tx.update(importRuns).set({ guardians: { ...(run?.guardians ?? {}), [childRowId]: accept ? [...others, guardianRowId] : others } }).where(eq(importRuns.id, runId));
    });
  }

  async setDefaults(runId: string, defaults: ImportDefaults): Promise<void> {
    await this.db.update(importRuns).set({ defaults }).where(and(eq(importRuns.id, runId), eq(importRuns.state, 'validated')));
  }

  async rowCount(runId: string): Promise<number> {
    return this.db.$count(importRows, eq(importRows.runId, runId));
  }

  async latestBatch(runId: string) {
    const [batch] = await this.db.select({ id: formBatches.id, createdAt: formBatches.createdAt, pdfKey: formBatches.pdfKey }).from(formBatches).where(eq(formBatches.importRunId, runId)).orderBy(desc(formBatches.createdAt)).limit(1);
    return batch;
  }

  async updateRow(runId: string, rowId: string, patch: { edits?: Record<string, string | null>; skipped?: boolean; included?: boolean }): Promise<boolean> {
    const values = {
      ...(patch.edits ? { edits: patch.edits } : {}),
      ...(patch.skipped !== undefined ? { skipped: patch.skipped ? 1 : 0 } : {}),
      ...(patch.included !== undefined ? { included: patch.included ? 1 : 0 } : {}),
    };
    const [result] = await this.db.update(importRows).set(values).where(and(eq(importRows.id, rowId), eq(importRows.runId, runId)));
    return result.affectedRows > 0;
  }

  async row(runId: string, rowId: string) {
    const [row] = await this.db.select().from(importRows).where(and(eq(importRows.id, rowId), eq(importRows.runId, runId)));
    return row;
  }

  history(createdBy: string | null) {
    return this.db
      .select()
      .from(importRuns)
      .where(createdBy ? eq(importRuns.createdBy, createdBy) : undefined)
      .orderBy(desc(importRuns.createdAt))
      .limit(30);
  }

  async takenNumbers(): Promise<Set<string>> {
    const rows = await this.db.select({ number: members.memberNumber }).from(members);
    return new Set(rows.map((r) => r.number.toLowerCase()));
  }

  async savedMapping(): Promise<SavedImportMapping | null> {
    const [row] = await this.db.select({ importMapping: memberSettings.importMapping }).from(memberSettings).where(eq(memberSettings.id, SETTINGS_ID));
    return (row?.importMapping as SavedImportMapping | null) ?? null;
  }

  async saveMapping(mapping: SavedImportMapping): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockSettings(tx);
      await tx.update(memberSettings).set({ importMapping: mapping, updatedAt: new Date() }).where(eq(memberSettings.id, SETTINGS_ID));
    });
  }

  existing(visible: SQL): Promise<ExistingMember[]> {
    return this.db
      .select({
        id: members.id,
        memberNumber: members.memberNumber,
        firstName: members.firstName,
        lastName: members.lastName,
        birthDate: members.birthDate,
        gender: members.gender,
        email: members.email,
        phone: members.phone,
        mobile: members.mobile,
        street: members.street,
        postalCode: members.postalCode,
        city: members.city,
        entryDate: members.entryDate,
      })
      .from(members)
      .where(and(visible, isNull(members.reducedAt)));
  }

  ensembleNames(ids: readonly string[] | 'all') {
    return this.db
      .select({ id: ensembles.id, name: ensembles.name })
      .from(ensembles)
      .where(and(isNull(ensembles.archivedAt), ids === 'all' ? undefined : ids.length ? inArray(ensembles.id, [...ids]) : sql`false`))
      .orderBy(asc(ensembles.name));
  }

  async membershipOf(memberId: string): Promise<string | null> {
    const [row] = await this.db.select({ id: clubMembershipMembers.membershipId }).from(clubMembershipMembers).where(eq(clubMembershipMembers.memberId, memberId)).limit(1);
    return row?.id ?? null;
  }

  async claimCommit(runId: string, at: Date): Promise<boolean> {
    const [result] = await this.db.update(importRuns).set({ state: 'committing', committedAt: at }).where(and(eq(importRuns.id, runId), eq(importRuns.state, 'validated')));
    return result.affectedRows > 0;
  }

  async recordRow(rowId: string, memberId: string, previous: Record<string, string | null> | null): Promise<void> {
    await this.db.update(importRows).set({ memberId, previous }).where(eq(importRows.id, rowId));
  }

  async createdByRun(runId: string): Promise<string[]> {
    const rows = await this.db.select({ id: members.id }).from(members).where(eq(members.origin, `import:${runId}`));
    return rows.map((r) => r.id);
  }

  async stalledRuns(before: Date): Promise<string[]> {
    const rows = await this.db.select({ id: importRuns.id }).from(importRuns).where(and(eq(importRuns.state, 'committing'), lt(importRuns.committedAt, before)));
    return rows.map((r) => r.id);
  }

  async claimStalled(runId: string, before: Date): Promise<Date | null> {
    const [run] = await this.db.select({ committedAt: importRuns.committedAt }).from(importRuns).where(and(eq(importRuns.id, runId), eq(importRuns.state, 'committing'), lt(importRuns.committedAt, before)));
    if (!run?.committedAt) return null;
    const [result] = await this.db
      .update(importRuns)
      .set({ committedAt: new Date() })
      .where(and(eq(importRuns.id, runId), eq(importRuns.state, 'committing'), eq(importRuns.committedAt, run.committedAt)));
    return result.affectedRows > 0 ? run.committedAt : null;
  }

  releaseCommit(runId: string): Promise<void> {
    return this.db.transaction(async (tx) => {
      await tx.update(importRows).set({ memberId: null, previous: null }).where(eq(importRows.runId, runId));
      await tx.update(importRuns).set({ state: 'validated', committedAt: null }).where(and(eq(importRuns.id, runId), eq(importRuns.state, 'committing')));
    });
  }

  finishCommit(runId: string, results: readonly { rowId: string; memberId: string; previous: Record<string, string | null> | null }[], counts: { created: number; updated: number }, rollbackUntil: Date): Promise<void> {
    return this.db.transaction(async (tx) => {
      for (const r of results) await tx.update(importRows).set({ memberId: r.memberId, previous: r.previous }).where(eq(importRows.id, r.rowId));
      await tx.update(importRuns).set({ state: 'committed', committedAt: new Date(), rollbackUntil, ...counts }).where(eq(importRuns.id, runId));
    });
  }

  updateMember(memberId: string, changes: Record<string, string | null>, customChanges: Readonly<Record<string, unknown>>): Promise<Record<string, string | null> | null> {
    return this.db.transaction(async (tx) => {
      const [member] = await tx.select().from(members).where(eq(members.id, memberId)).for('update');
      if (!member) return null;
      const previous: Record<string, string | null> = {};
      for (const field of Object.keys(changes)) previous[field] = (member[field as (typeof RESTORABLE)[number]] as string | null) ?? null;
      const currentCustom = (await memberFieldValuesOf(tx, [memberId])).get(memberId) ?? {};
      const fieldIds = Object.keys(customChanges);
      for (const fieldId of fieldIds) previous[`${FIELD_TARGET_PREFIX}${fieldId}`] = currentCustom[fieldId] === undefined ? null : JSON.stringify(currentCustom[fieldId]);
      await tx.update(members).set({ ...changes, updatedAt: new Date() }).where(eq(members.id, memberId));
      await writeMemberFieldValues(tx, memberId, fieldIds, customChanges);
      return previous;
    });
  }

  rollbackBlockers(runIds: readonly string[]): Promise<RollbackBlocker[]> {
    return rollbackBlockersIn(this.db, runIds);
  }

  blockedMembers(memberIds: readonly string[], visible: SQL) {
    if (!memberIds.length) return Promise.resolve([]);
    return this.db
      .select({ id: members.id, firstName: members.firstName, lastName: members.lastName, memberNumber: members.memberNumber })
      .from(members)
      .where(and(inArray(members.id, [...memberIds]), visible))
      .orderBy(asc(members.lastName), asc(members.firstName));
  }

  deleteCreated(memberIds: readonly string[]): Promise<void> {
    if (!memberIds.length) return Promise.resolve();
    return this.db.transaction((tx) => deleteMembersInTx(tx, memberIds));
  }

  restoreUpdated(rows: readonly { memberId: string; previous: Record<string, string | null> }[], window: { from: Date; to: Date }): Promise<void> {
    return this.db.transaction((tx) => restoreInTx(tx, rows, window));
  }

  rollback(runId: string, now: Date): Promise<RollbackResult> {
    return this.db.transaction(async (tx) => {
      const [run] = await tx.select().from(importRuns).where(eq(importRuns.id, runId)).for('update');
      if (run?.state !== 'committed' || !run.committedAt || !run.rollbackUntil) return { status: 'not-committed' };
      if (run.rollbackUntil < now) return { status: 'expired' };
      const rows = await tx
        .select({ memberId: members.id, previous: importRows.previous })
        .from(importRows)
        .innerJoin(members, eq(members.id, importRows.memberId))
        .where(eq(importRows.runId, runId))
        .for('update');
      const blocked = await rollbackBlockersIn(tx, [runId]);
      if (blocked.length) return { status: 'blocked', memberIds: [...new Set(blocked.map((b) => b.memberId))] };
      if (run.mode === 'create') await deleteMembersInTx(tx, rows.map((r) => r.memberId));
      else await restoreInTx(tx, rows.map((r) => ({ memberId: r.memberId, previous: r.previous ?? {} })), { from: run.createdAt, to: run.committedAt });
      await tx.update(importRuns).set({ state: 'rolled-back', rolledBackAt: now }).where(eq(importRuns.id, runId));
      return { status: 'done' };
    });
  }
}

async function rollbackBlockersIn(db: Database | Tx, runIds: readonly string[]): Promise<RollbackBlocker[]> {
  if (!runIds.length) return [];
  const changedLater = db
    .select({ one: sql`1` })
    .from(auditEntries)
    .where(and(eq(auditEntries.memberId, members.id), eq(auditEntries.kind, 'change'), sql`${auditEntries.at} > ${importRuns.committedAt}`, ne(auditEntries.block, IMPORT_AUDIT_BLOCK)));
  const edited = await db
    .selectDistinct({ runId: importRows.runId, memberId: members.id })
    .from(importRows)
    .innerJoin(importRuns, eq(importRuns.id, importRows.runId))
    .innerJoin(members, eq(members.id, importRows.memberId))
    .where(and(inArray(importRows.runId, [...runIds]), or(sql`${members.updatedAt} > ${importRuns.committedAt}`, exists(changedLater))));
  const childRow = alias(importRows, 'child_row');
  const childInRun = db
    .select({ one: sql`1` })
    .from(childRow)
    .where(and(eq(childRow.runId, importRows.runId), eq(childRow.memberId, memberRelations.memberId)));
  const guardians = await db
    .selectDistinct({ runId: importRows.runId, memberId: members.id })
    .from(importRows)
    .innerJoin(importRuns, eq(importRuns.id, importRows.runId))
    .innerJoin(members, eq(members.id, importRows.memberId))
    .innerJoin(memberRelations, eq(memberRelations.guardianMemberId, members.id))
    .where(and(inArray(importRows.runId, [...runIds]), eq(importRuns.mode, 'create'), notExists(childInRun)));
  return [...edited.map((r) => ({ ...r, reason: 'edited' as const })), ...guardians.map((r) => ({ ...r, reason: 'guardian' as const }))];
}

async function deleteMembersInTx(tx: Tx, memberIds: readonly string[]): Promise<void> {
  if (!memberIds.length) return;
  const ids = [...memberIds];
  const memberships = await tx.selectDistinct({ id: clubMembershipMembers.membershipId }).from(clubMembershipMembers).where(inArray(clubMembershipMembers.memberId, ids));
  await tx.delete(memberRelations).where(inArray(memberRelations.memberId, ids));
  const linked = await tx.selectDistinct({ member: members }).from(members).innerJoin(memberRelations, eq(memberRelations.guardianMemberId, members.id)).where(inArray(members.id, ids));
  for (const { member } of linked) await keepGuardianAsPerson(tx, member);
  await tx.delete(members).where(inArray(members.id, ids));
  if (memberships.length) {
    await tx
      .delete(clubMemberships)
      .where(and(inArray(clubMemberships.id, memberships.map((m) => m.id)), sql`not exists (select 1 from club_membership_members cmm where cmm.membership_id = club_memberships.id)`));
  }
}

async function restoreInTx(tx: Tx, rows: readonly { memberId: string; previous: Record<string, string | null> }[], window: { from: Date; to: Date }): Promise<void> {
  const fieldIds = new Set((await memberFieldDefinitions(tx)).map((d) => d.id));
  for (const row of [...rows].reverse()) {
    const restore = Object.fromEntries(Object.entries(row.previous).filter(([field]) => (RESTORABLE as readonly string[]).includes(field)));
    if (Object.keys(restore).length) await tx.update(members).set({ ...restore, updatedAt: new Date() }).where(eq(members.id, row.memberId));
    const custom = Object.entries(row.previous).filter(([field]) => field.startsWith(FIELD_TARGET_PREFIX) && fieldIds.has(field.slice(FIELD_TARGET_PREFIX.length)));
    if (custom.length) {
      const values = Object.fromEntries(custom.map(([field, value]) => [field.slice(FIELD_TARGET_PREFIX.length), value === null ? null : (JSON.parse(value) as unknown)]));
      await writeMemberFieldValues(tx, row.memberId, Object.keys(values), values);
    }
  }
  const ids = [...new Set(rows.map((r) => r.memberId))];
  if (ids.length) {
    await tx
      .delete(memberConsents)
      .where(and(inArray(memberConsents.memberId, ids), eq(memberConsents.form, 'import'), gte(memberConsents.recordedAt, window.from), lte(memberConsents.recordedAt, window.to)));
  }
}
