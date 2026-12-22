import { isLockTimeout, isUniqueViolation } from './db-errors';

describe('database error codes', () => {
  it('finds the code in the chain of causes', () => {
    const wrapped = new Error('Failed query', { cause: Object.assign(new Error('timeout'), { code: 'ER_LOCK_WAIT_TIMEOUT' }) });
    expect(isLockTimeout(wrapped)).toBe(true);
    expect(isUniqueViolation(wrapped)).toBe(false);
    expect(isLockTimeout(undefined)).toBe(false);
  });
});
