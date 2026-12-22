import { eq } from 'drizzle-orm';
import { ProblemException } from '../common/problem-details/problem.exception';
import type { Tx } from '../db/database';
import { isLockTimeout } from '../db/db-errors';
import { scoreImportLock } from '../db/schema';

export async function lockImports(tx: Tx): Promise<void> {
  try {
    await tx.select({ id: scoreImportLock.id }).from(scoreImportLock).where(eq(scoreImportLock.id, 1)).for('update');
  } catch (error) {
    if (isLockTimeout(error)) throw ProblemException.conflict('import-busy', 'Another score import is still running');
    throw error;
  }
}
