import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, lt, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { MailValues, RecipientFilter } from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database } from '../db/database';
import { withNameTaken } from '../db/db-errors';
import {
  clubMembershipMembers,
  clubMembershipModels,
  ensembles,
  mailSendRecipients,
  mailSends,
  mailTemplates,
  memberEnsembles,
  memberQualifications,
  memberRelations,
  members,
  qualificationTypes,
  recipientLists,
} from '../db/schema';
import { activeAssignment } from '../members-core/member-scope';

export interface NewRecipient {
  email: string;
  memberIds: string[];
  vars: MailValues;
  tokenHash: string | null;
  pendingToken: string | null;
}

const current = (from: AnyColumn, to: AnyColumn, today: string) => sql`(${from} <= ${today} and (${to} is null or ${to} >= ${today}))`;

@Injectable()
export class MailingRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  candidates(visible: SQL, today: string) {
    return this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        birthDate: members.birthDate,
        gender: members.gender,
        email: members.email,
        statusKey: sql<string | null>`(select h.status_key from member_status_history h where h.member_id = members.id and h.valid_from <= ${today} order by h.valid_from desc limit 1)`,
      })
      .from(members)
      .where(visible)
      .orderBy(asc(members.lastName), asc(members.firstName));
  }

  ensembleAssignments(visible: SQL, today: string) {
    return this.db.select({ memberId: memberEnsembles.memberId, ensembleId: memberEnsembles.ensembleId }).from(memberEnsembles).innerJoin(members, eq(members.id, memberEnsembles.memberId)).where(and(visible, activeAssignment(today)));
  }

  models(visible: SQL, today: string) {
    return this.db
      .select({ memberId: clubMembershipMembers.memberId, modelKey: clubMembershipModels.modelKey })
      .from(clubMembershipMembers)
      .innerJoin(members, eq(members.id, clubMembershipMembers.memberId))
      .innerJoin(clubMembershipModels, eq(clubMembershipModels.membershipId, clubMembershipMembers.membershipId))
      .where(and(visible, current(clubMembershipMembers.validFrom, clubMembershipMembers.validTo, today), current(clubMembershipModels.validFrom, clubMembershipModels.validTo, today)));
  }

  guardians(memberIds: readonly string[]) {
    if (!memberIds.length) return Promise.resolve([]);
    return this.db
      .select({
        memberId: memberRelations.memberId,
        firstName: sql<string | null>`coalesce(g.first_name, ${memberRelations.firstName})`,
        lastName: sql<string | null>`coalesce(g.last_name, ${memberRelations.lastName})`,
        email: sql<string | null>`coalesce(g.email, ${memberRelations.email})`,
        gender: sql<string | null>`g.gender`,
      })
      .from(memberRelations)
      .leftJoin(sql`members g`, sql`g.id = ${memberRelations.guardianMemberId}`)
      .where(inArray(memberRelations.memberId, [...memberIds]));
  }

  qualifications(visible: SQL, typeId: string) {
    return this.db
      .select({ memberId: memberQualifications.memberId, typeId: memberQualifications.typeId, validUntil: memberQualifications.validUntil, reminderMonths: qualificationTypes.reminderMonths })
      .from(memberQualifications)
      .innerJoin(members, eq(members.id, memberQualifications.memberId))
      .innerJoin(qualificationTypes, eq(qualificationTypes.id, memberQualifications.typeId))
      .where(and(visible, eq(memberQualifications.typeId, typeId)));
  }

  ensembleOptions(ids: readonly string[] | 'all') {
    return this.db
      .select({ id: ensembles.id, name: ensembles.name })
      .from(ensembles)
      .where(and(isNull(ensembles.archivedAt), ids === 'all' ? undefined : ids.length ? inArray(ensembles.id, [...ids]) : sql`false`))
      .orderBy(asc(ensembles.name));
  }

  qualificationTypeOptions() {
    return this.db.select({ id: qualificationTypes.id, name: qualificationTypes.name }).from(qualificationTypes).where(isNull(qualificationTypes.archivedAt)).orderBy(asc(qualificationTypes.name));
  }

  lists() {
    return this.db.select().from(recipientLists).orderBy(asc(recipientLists.name));
  }

  async list(id: string) {
    const [row] = await this.db.select().from(recipientLists).where(eq(recipientLists.id, id));
    return row ?? null;
  }

  saveList(name: string, filter: RecipientFilter, user: { id: string; name: string }): Promise<void> {
    return withNameTaken(async () => {
      await this.db
        .insert(recipientLists)
        .values({ id: uuidv7(), name, filter, updatedBy: user.id, updatedByName: user.name })
        .onDuplicateKeyUpdate({ set: { filter, updatedBy: user.id, updatedByName: user.name, updatedAt: new Date() } });
    });
  }

  async deleteList(id: string): Promise<boolean> {
    const [result] = await this.db.delete(recipientLists).where(eq(recipientLists.id, id));
    return result.affectedRows > 0;
  }

  templates() {
    return this.db.select().from(mailTemplates).orderBy(asc(mailTemplates.name));
  }

  async saveTemplate(input: { id: string | null; name: string; subject: string; body: string; necessary: boolean }, userId: string): Promise<boolean> {
    return withNameTaken(async () => {
      const values = { name: input.name, subject: input.subject, body: input.body, necessary: input.necessary, updatedBy: userId, updatedAt: new Date() };
      if (!input.id) {
        await this.db.insert(mailTemplates).values({ id: uuidv7(), ...values });
        return true;
      }
      const [result] = await this.db.update(mailTemplates).set(values).where(eq(mailTemplates.id, input.id));
      return result.affectedRows > 0;
    });
  }

  async deleteTemplate(id: string): Promise<boolean> {
    const [result] = await this.db.delete(mailTemplates).where(eq(mailTemplates.id, id));
    return result.affectedRows > 0;
  }

  createSend(send: { userId: string; userName: string; listName: string | null; subject: string; body: string; necessary: boolean }, recipients: readonly NewRecipient[]): Promise<string> {
    const id = uuidv7();
    return this.db.transaction(async (tx) => {
      await tx.insert(mailSends).values({ id, ...send, recipients: recipients.length });
      for (let i = 0; i < recipients.length; i += 500) {
        await tx.insert(mailSendRecipients).values(recipients.slice(i, i + 500).map((r) => ({ id: uuidv7(), sendId: id, ...r })));
      }
      return id;
    });
  }

  history(limit: number) {
    return this.db
      .select({
        id: mailSends.id,
        createdAt: mailSends.createdAt,
        by: mailSends.userName,
        listName: mailSends.listName,
        subject: mailSends.subject,
        necessary: mailSends.necessary,
        recipients: mailSends.recipients,
        sent: sql<number>`(select count(*) from mail_send_recipients r where r.send_id = mail_sends.id and r.state = 'sent')`,
        failed: sql<number>`(select count(*) from mail_send_recipients r where r.send_id = mail_sends.id and r.state = 'failed')`,
        open: sql<number>`(select count(*) from mail_send_recipients r where r.send_id = mail_sends.id and r.state in ('pending', 'sending'))`,
      })
      .from(mailSends)
      .orderBy(desc(mailSends.createdAt))
      .limit(limit);
  }

  claim(limit: number, staleBefore: Date) {
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: mailSendRecipients.id })
        .from(mailSendRecipients)
        .where(or(eq(mailSendRecipients.state, 'pending'), and(eq(mailSendRecipients.state, 'sending'), lt(mailSendRecipients.claimedAt, staleBefore))))
        .orderBy(asc(mailSendRecipients.id))
        .limit(limit)
        .for('update', { skipLocked: true });
      if (!rows.length) return [];
      const ids = rows.map((r) => r.id);
      await tx
        .update(mailSendRecipients)
        .set({ state: 'sending', claimedAt: new Date(), attempts: sql`${mailSendRecipients.attempts} + 1` })
        .where(inArray(mailSendRecipients.id, ids));
      return tx
        .select({ id: mailSendRecipients.id, email: mailSendRecipients.email, vars: mailSendRecipients.vars, pendingToken: mailSendRecipients.pendingToken, memberIds: mailSendRecipients.memberIds, attempts: mailSendRecipients.attempts, subject: mailSends.subject, body: mailSends.body, necessary: mailSends.necessary })
        .from(mailSendRecipients)
        .innerJoin(mailSends, eq(mailSends.id, mailSendRecipients.sendId))
        .where(inArray(mailSendRecipients.id, ids));
    });
  }

  async finish(id: string, state: 'sent' | 'failed' | 'pending'): Promise<void> {
    await this.db
      .update(mailSendRecipients)
      .set({ state, claimedAt: null, sentAt: state === 'sent' ? new Date() : null, ...(state === 'pending' ? {} : { pendingToken: null }) })
      .where(and(eq(mailSendRecipients.id, id), eq(mailSendRecipients.state, 'sending')));
  }

  async recipientByToken(tokenHash: string): Promise<{ id: string; memberIds: string[] } | null> {
    const [row] = await this.db.select({ id: mailSendRecipients.id, memberIds: mailSendRecipients.memberIds }).from(mailSendRecipients).where(eq(mailSendRecipients.tokenHash, tokenHash));
    return row ?? null;
  }

  async markUnsubscribed(id: string): Promise<void> {
    await this.db.update(mailSendRecipients).set({ unsubscribedAt: new Date() }).where(and(eq(mailSendRecipients.id, id), isNull(mailSendRecipients.unsubscribedAt)));
  }

  async unclaim(ids: readonly string[]): Promise<void> {
    if (!ids.length) return;
    await this.db
      .update(mailSendRecipients)
      .set({ state: 'pending', claimedAt: null, attempts: sql`greatest(${mailSendRecipients.attempts} - 1, 0)` })
      .where(and(inArray(mailSendRecipients.id, [...ids]), eq(mailSendRecipients.state, 'sending')));
  }

  async anonymizeBefore(before: Date): Promise<number> {
    const [result] = await this.db
      .update(mailSendRecipients)
      .set({ email: '', vars: { anrede: '', vorname: '', nachname: '', kind_vorname: '' }, memberIds: [], tokenHash: null, pendingToken: null })
      .where(and(inArray(mailSendRecipients.sendId, this.db.select({ id: mailSends.id }).from(mailSends).where(lt(mailSends.createdAt, before))), inArray(mailSendRecipients.state, ['sent', 'failed']), sql`${mailSendRecipients.email} <> ''`));
    return result.affectedRows;
  }
}
