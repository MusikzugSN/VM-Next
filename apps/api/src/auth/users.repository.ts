import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, isNull } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { clubSettings, ensembles, memberships, roles, users } from '../db/schema';
import type { IdentityClaims } from './oidc.client';

export interface LoginUser {
  id: string;
  status: 'active' | 'blocked';
  created: boolean;
  isAdmin: boolean;
}

export const USERS_REPOSITORY = Symbol('UsersRepository');

export interface IUsersRepository {
  upsertOnLogin(claims: IdentityClaims, now: Date): Promise<LoginUser>;
  subjectOf(userId: string): Promise<string | null>;
}

@Injectable()
export class UsersRepository implements IUsersRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async subjectOf(userId: string): Promise<string | null> {
    const [user] = await this.db.select({ sub: users.oidcSub }).from(users).where(eq(users.id, userId));
    return user?.sub ?? null;
  }

  async upsertOnLogin(claims: IdentityClaims, now: Date): Promise<LoginUser> {
    const profile = {
      name: claims.name ?? claims.email ?? claims.sub,
      email: claims.email,
      pictureUrl: claims.picture,
    };

    return this.db.transaction(async (tx) => {
      await tx.select().from(clubSettings).where(eq(clubSettings.id, 1)).for('update');

      const [existing] = await tx
        .select({ id: users.id, status: users.status, isAdmin: users.isAdmin })
        .from(users)
        .where(eq(users.oidcSub, claims.sub));
      if (existing) {
        await tx
          .update(users)
          .set({ ...profile, lastLoginAt: now, updatedAt: now })
          .where(eq(users.oidcSub, claims.sub));
        return { ...existing, created: false };
      }

      const [{ total }] = await tx.select({ total: count() }).from(users);
      const isFirst = total === 0;
      const id = uuidv7();
      await tx.insert(users).values({
        id,
        oidcSub: claims.sub,
        ...profile,
        isAdmin: isFirst,
        lastLoginAt: now,
        createdAt: now,
        updatedAt: now,
      });

      const target = isFirst ? await this.rootAdminTarget(tx) : await this.defaultTarget(tx);
      if (target) await tx.insert(memberships).values({ userId: id, ...target, createdAt: now });

      return { id, status: 'active', created: true, isAdmin: isFirst };
    });
  }

  private async defaultTarget(tx: Tx): Promise<{ ensembleId: string; roleId: string } | null> {
    const [row] = await tx
      .select({ ensembleId: clubSettings.defaultEnsembleId, roleId: clubSettings.defaultRoleId })
      .from(clubSettings)
      .innerJoin(ensembles, eq(ensembles.id, clubSettings.defaultEnsembleId))
      .where(and(eq(clubSettings.id, 1), isNull(ensembles.archivedAt)));
    return row?.ensembleId && row.roleId ? { ensembleId: row.ensembleId, roleId: row.roleId } : null;
  }

  private async rootAdminTarget(tx: Tx): Promise<{ ensembleId: string; roleId: string } | null> {
    const [root] = await tx.select({ id: ensembles.id }).from(ensembles).where(eq(ensembles.isRoot, true));
    const [admin] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.defaultKey, 'admin'));
    return root && admin ? { ensembleId: root.id, roleId: admin.id } : null;
  }
}

