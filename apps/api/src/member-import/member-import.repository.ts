import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, lte, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { auditEntries, clubMembershipMembers, clubMemberships, ensembles, importRows, importRuns, memberConsents, memberRelations, members, memberSettings, type ImportMappingData } from '../db/schema';
import { lockSettings, SETTINGS_ID } from '../member-settings/member-number.repository';
import { memberFieldDefinitions, memberFieldValuesOf, writeMemberFieldValues } from '../member-settings/member-fields.repository';
import { FIELD_TARGET_PREFIX } from '@vm-web/shared';
import type { ExistingMember, StoredRow } from './import-rows';

export type ImportRunRow = typeof importRuns.$inferSelect;
export interface SavedImportMapping {
  columns: Record<string, string | null>;
  valueMapping: Record<string, Record<string, string | null>>;
}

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

  async referencedByOthers(memberIds: readonly string[]): Promise<string[]> {
    if (!memberIds.length) return [];
    const rows = await this.db
      .selectDistinct({ id: memberRelations.guardianMemberId })
      .from(memberRelations)
      .where(and(inArray(memberRelations.guardianMemberId, [...memberIds]), notInArray(memberRelations.memberId, [...memberIds])));
    return rows.map((r) => r.id as string);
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

  async editedAfter(memberIds: readonly string[], since: Date): Promise<string[]> {
    if (!memberIds.length) return [];
    const rows = await this.db
      .selectDistinct({ memberId: auditEntries.memberId })
      .from(auditEntries)
      .where(and(inArray(auditEntries.memberId, [...memberIds]), eq(auditEntries.kind, 'change'), gt(auditEntries.at, since), ne(auditEntries.block, IMPORT_AUDIT_BLOCK)));
    const touched = await this.db
      .select({ memberId: members.id })
      .from(members)
      .where(and(inArray(members.id, [...memberIds]), gt(members.updatedAt, since)));
    return [...new Set([...rows.map((r) => r.memberId as string), ...touched.map((r) => r.memberId)])];
  }

  deleteCreated(memberIds: readonly string[]): Promise<void> {
    if (!memberIds.length) return Promise.resolve();
    return this.db.transaction((tx) => deleteMembersInTx(tx, memberIds));
  }

  restoreUpdated(rows: readonly { memberId: string; previous: Record<string, string | null> }[], window: { from: Date; to: Date }): Promise<void> {
    return this.db.transaction((tx) => restoreInTx(tx, rows, window));
  }

  rollbackCreated(runId: string, memberIds: readonly string[]): Promise<boolean> {
    return this.rollback(runId, (tx) => deleteMembersInTx(tx, memberIds));
  }

  rollbackUpdated(runId: string, rows: readonly { memberId: string; previous: Record<string, string | null> }[], window: { from: Date; to: Date }): Promise<boolean> {
    return this.rollback(runId, (tx) => restoreInTx(tx, rows, window));
  }

  private rollback(runId: string, apply: (tx: Tx) => Promise<void>): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [run] = await tx.select({ state: importRuns.state }).from(importRuns).where(eq(importRuns.id, runId)).for('update');
      if (run?.state !== 'committed') return false;
      await apply(tx);
      await tx.update(importRuns).set({ state: 'rolled-back', rolledBackAt: new Date() }).where(eq(importRuns.id, runId));
      return true;
    });
  }
}

async function deleteMembersInTx(tx: Tx, memberIds: readonly string[]): Promise<void> {
  if (!memberIds.length) return;
  const ids = [...memberIds];
  const memberships = await tx.selectDistinct({ id: clubMembershipMembers.membershipId }).from(clubMembershipMembers).where(inArray(clubMembershipMembers.memberId, ids));
  await tx.update(memberRelations).set({ guardianMemberId: null }).where(inArray(memberRelations.guardianMemberId, ids));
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
