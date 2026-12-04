import { and, count, eq } from 'drizzle-orm';
import type { Tx } from '../db/database';
import { users } from '../db/schema';
import { lockClubSettings } from '../system/club-settings-lock';

export async function blockUserAccount(tx: Tx, userId: string): Promise<boolean | null> {
  await lockClubSettings(tx);
  const [user] = await tx.select().from(users).where(eq(users.id, userId)).for('update');
  if (!user || user.status === 'blocked') return false;
  if (user.isAdmin) {
    const [{ n }] = await tx
      .select({ n: count() })
      .from(users)
      .where(and(eq(users.isAdmin, true), eq(users.status, 'active')));
    if (n <= 1) return null;
  }
  await tx.update(users).set({ status: 'blocked', updatedAt: new Date() }).where(eq(users.id, userId));
  return true;
}
