import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { members } from '../db/schema';
import type { IdentityClaims } from './oidc.client';

@Injectable()
export class MemberLinkRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async linkOnLogin(userId: string, claims: Pick<IdentityClaims, 'sub' | 'email' | 'emailVerified'>): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [linked] = await tx.select({ id: members.id }).from(members).where(eq(members.accountUserId, userId));
      if (linked) return null;
      const byEmail = claims.email && claims.emailVerified ? and(isNotNull(members.idpInvitedAt), sql`lower(${members.email}) = lower(${claims.email})`) : undefined;
      const candidates = await tx
        .select({ id: members.id, sub: members.idpSubject })
        .from(members)
        .where(and(isNull(members.accountUserId), or(eq(members.idpSubject, claims.sub), byEmail)))
        .for('update');
      const target = candidates.find((c) => c.sub === claims.sub) ?? (candidates.length === 1 ? candidates[0] : undefined);
      if (!target) return null;
      await tx.update(members).set({ accountUserId: userId, idpSubject: claims.sub, accountLinkedAt: new Date(), updatedAt: new Date() }).where(eq(members.id, target.id));
      return target.id;
    });
  }
}
