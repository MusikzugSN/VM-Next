import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, exists, inArray, isNull, notExists, sql, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { isUniqueViolation } from '../db/db-errors';
import { members, memberships, users } from '../db/schema';
import { AuditRepository, type AuditEntryInput } from '../members-core/audit/audit.repository';
import { blockUserAccount } from '../members-core/account-lock';

@Injectable()
export class AccountRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(AuditRepository) private readonly audit: AuditRepository,
  ) {}

  async view(memberId: string) {
    const [row] = await this.db
      .select({
        member: {
          id: members.id,
          firstName: members.firstName,
          lastName: members.lastName,
          email: members.email,
          birthDate: members.birthDate,
          accountUserId: members.accountUserId,
          idpSubject: members.idpSubject,
          idpUsername: members.idpUsername,
          idpInvitedAt: members.idpInvitedAt,
          accountLinkedAt: members.accountLinkedAt,
        },
        user: { id: users.id, name: users.name, email: users.email, status: users.status, lastLoginAt: users.lastLoginAt },
      })
      .from(members)
      .leftJoin(users, eq(users.id, members.accountUserId))
      .where(eq(members.id, memberId));
    return row;
  }

  async markPending(memberId: string, input: { subject: string | null; username: string }, audit: readonly AuditEntryInput[] = []): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(members).set({ idpSubject: input.subject, idpUsername: input.username, idpInvitedAt: new Date(), updatedAt: new Date() }).where(eq(members.id, memberId));
      await this.audit.insert(audit, tx);
    });
  }

  async cancelInvite(memberId: string): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [member] = await tx.select({ username: members.idpUsername, invitedAt: members.idpInvitedAt }).from(members).where(and(eq(members.id, memberId), isNull(members.accountUserId))).for('update');
      if (!member?.invitedAt) return null;
      await tx.update(members).set({ idpSubject: null, idpUsername: null, idpInvitedAt: null, updatedAt: new Date() }).where(eq(members.id, memberId));
      return member.username ?? '';
    });
  }

  linkableUsers(ensembleIds: readonly string[] | null) {
    return this.db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(and(eq(users.status, 'active'), notExists(this.db.select({ id: members.id }).from(members).where(eq(members.accountUserId, users.id))), this.inEnsembles(ensembleIds)))
      .orderBy(asc(sql`lower(${users.name})`))
      .limit(200);
  }

  private inEnsembles(ensembleIds: readonly string[] | null): SQL | undefined {
    if (ensembleIds === null) return undefined;
    if (!ensembleIds.length) return sql`false`;
    return exists(
      this.db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.userId, users.id), inArray(memberships.ensembleId, [...ensembleIds]))),
    );
  }

  async link(memberId: string, userId: string, ensembleIds: readonly string[] | null): Promise<'linked' | 'not-found' | 'already-linked'> {
    try {
      return await this.db.transaction(async (tx) => {
        const [member] = await tx.select({ accountUserId: members.accountUserId }).from(members).where(eq(members.id, memberId)).for('update');
        if (!member) return 'not-found';
        if (member.accountUserId) return 'already-linked';
        const [user] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, userId), this.inEnsembles(ensembleIds)));
        if (!user) return 'not-found';
        await tx.update(members).set({ accountUserId: userId, idpSubject: null, accountLinkedAt: new Date(), updatedAt: new Date() }).where(eq(members.id, memberId));
        return 'linked';
      });
    } catch (error) {
      if (isUniqueViolation(error)) return 'already-linked';
      throw error;
    }
  }

  async unlink(memberId: string): Promise<{ userId: string | null; ibanRemoved: boolean } | null> {
    return this.db.transaction(async (tx) => {
      const [member] = await tx.select({ accountUserId: members.accountUserId, iban: members.iban }).from(members).where(eq(members.id, memberId)).for('update');
      if (!member) return null;
      await tx
        .update(members)
        .set({ accountUserId: null, idpSubject: null, idpUsername: null, idpInvitedAt: null, accountLinkedAt: null, iban: null, updatedAt: new Date() })
        .where(eq(members.id, memberId));
      return { userId: member.accountUserId, ibanRemoved: member.iban !== null };
    });
  }

  lock(memberId: string): Promise<'locked' | 'unchanged' | 'no-account' | 'last-admin'> {
    return this.db.transaction(async (tx) => {
      const [member] = await tx.select({ accountUserId: members.accountUserId }).from(members).where(and(eq(members.id, memberId))).for('update');
      if (!member?.accountUserId) return 'no-account';
      const result = await blockUserAccount(tx, member.accountUserId);
      return result === null ? 'last-admin' : result ? 'locked' : 'unchanged';
    });
  }

  setIban(userId: string, iban: string | null): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [member] = await tx.select({ id: members.id }).from(members).where(eq(members.accountUserId, userId)).for('update');
      if (!member) return null;
      await tx.update(members).set({ iban, updatedAt: new Date() }).where(eq(members.id, member.id));
      return member.id;
    });
  }

  async memberOfUser(userId: string): Promise<string | null> {
    const [row] = await this.db.select({ id: members.id }).from(members).where(eq(members.accountUserId, userId));
    return row?.id ?? null;
  }
}
