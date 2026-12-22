import { ProblemException } from '../common/problem-details/problem.exception';

export const isUniqueViolation = (error: unknown): boolean => hasDatabaseCode(error, 'ER_DUP_ENTRY');

export const isLockTimeout = (error: unknown): boolean => hasDatabaseCode(error, 'ER_LOCK_WAIT_TIMEOUT');

const isDeadlock = (error: unknown): boolean => hasDatabaseCode(error, 'ER_LOCK_DEADLOCK');

export async function retryDeadlock<T>(transaction: () => Promise<T>, attempts = 3): Promise<T> {
  try {
    return await transaction();
  } catch (error) {
    if (attempts <= 1 || !isDeadlock(error)) throw error;
    return retryDeadlock(transaction, attempts - 1);
  }
}

function hasDatabaseCode(error: unknown, code: string): boolean {
  for (let e: unknown = error; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === code) return true;
  }
  return false;
}

export async function withNameTaken<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error)) throw ProblemException.conflict('name-taken');
    throw error;
  }
}
