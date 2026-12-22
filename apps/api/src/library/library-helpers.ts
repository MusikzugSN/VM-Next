import type { Permission, ScoreCandidate } from '@vm-web/shared';
import { and, asc, eq, like, or, sql, type SQL } from 'drizzle-orm';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { activeEnsembleOptions } from '../common/ensemble-tree';
import type { Database, Tx } from '../db/database';
import { decodeCursor, toPage } from '../common/pagination/cursor';
import { afterNameAndId } from '../common/pagination/keyset';
import { ensembles, scores, roles } from '../db/schema';
import { likePattern } from '../common/sql';

export async function ensembleOptions(db: Database, access: AccessContext, permission: Permission) {
  const ids = access.ensemblesWith(permission);
  if (!ids.length) throw ProblemException.forbidden();
  return activeEnsembleOptions(db, ids);
}

export async function assertActiveEnsemble(db: Database | Tx, ensembleId: string, path = '/body/ensembleId'): Promise<void> {
  const [row] = await db.select({ archivedAt: ensembles.archivedAt }).from(ensembles).where(eq(ensembles.id, ensembleId));
  if (!row) throw ProblemException.notFound('Unknown ensemble');
  if (row.archivedAt) throw ProblemException.validation([{ path, code: 'archived' }]);
}

export async function assertRoleExists(db: Database, roleId: string): Promise<void> {
  const [row] = await db.select({ id: roles.id }).from(roles).where(eq(roles.id, roleId));
  if (!row) throw ProblemException.notFound('Unknown role');
}

export function roleOptions(db: Database): Promise<{ id: string; name: string }[]> {
  return db.select({ id: roles.id, name: roles.name }).from(roles).orderBy(sql`lower(${roles.name})`);
}

export async function scoreCandidatePage(db: Database, query: { q: string; cursor?: string; limit: number }, containedSql: SQL<boolean>) {
  const rows = await scoreCandidates(db, query.q, containedSql, decodeCursor(query.cursor, 2), query.limit);
  return toPage(rows, query.limit, (r) => [r.sortKey, r.id], (r) => ({
    id: r.id,
    title: r.title,
    composer: r.composer,
    alreadyContained: Boolean(r.alreadyContained),
  }));
}

export async function scoreCandidates(
  db: Database,
  q: string,
  containedSql: SQL<boolean>,
  cursor: readonly (string | number | null)[] | undefined,
  limit: number,
): Promise<(ScoreCandidate & { sortKey: string })[]> {
  const pattern = likePattern(q);
  return db
    .select({
      id: scores.id,
      title: scores.title,
      composer: scores.composer,
      alreadyContained: containedSql,
      sortKey: sql<string>`lower(${scores.title})`,
    })
    .from(scores)
    .where(and(or(like(scores.title, pattern), like(scores.composer, pattern)), afterNameAndId(scores.title, scores.id, cursor)))
    .orderBy(sql`lower(${scores.title})`, asc(scores.id))
    .limit(limit + 1);
}

export function assertEnsembleInScope(access: AccessContext, permission: Permission, ensembleId: string): void {
  if (!access.ensemblesWith(permission).includes(ensembleId)) throw ProblemException.forbidden();
}

export function listEnsembles(access: AccessContext, permission: Permission, ensembleId: string | undefined): string[] {
  const ids = access.ensemblesWith(permission);
  return ensembleId ? ids.filter((id) => id === ensembleId) : ids;
}
