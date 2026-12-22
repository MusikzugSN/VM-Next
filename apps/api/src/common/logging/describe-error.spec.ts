import { DrizzleQueryError } from 'drizzle-orm/errors';
import { describeError, describeErrorWithStack } from './describe-error';

const duplicate = Object.assign(new Error("Duplicate entry 'anna@example.org' for key 'users.users_email_unique'"), {
  code: 'ER_DUP_ENTRY',
  sqlMessage: "Duplicate entry 'anna@example.org' for key 'users.users_email_unique'",
});

describe('describeError (V-23, V-25)', () => {
  it('names statement, code and key of a database error, but no values', () => {
    const text = describeErrorWithStack(new DrizzleQueryError('insert into `users` values (?)', ['anna@example.org', 'Geheim'], duplicate));
    expect(text).toContain('insert into `users` values (?); cause: ER_DUP_ENTRY (users.users_email_unique)');
    expect(text).toMatch(/\n\s+at /);
    expect(text).not.toMatch(/anna|Geheim|params/);
  });

  it('keeps the domain of e-mail addresses only', () => {
    expect(describeError(new Error('550 <anna.b@example.org>: unknown'))).toBe('Error: 550 <***@example.org>: unknown');
    expect(describeError('no reply from ben@example.org')).toBe('no reply from ***@example.org');
  });

  it('masks very long texts without delay', () => {
    const long = '!'.repeat(1_000_000);
    const start = performance.now();
    expect(describeError(`${long} anna@example.org`)).toBe(`${long} ***@example.org`);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('follows causes without running in circles', () => {
    const error = new Error('fetch failed', { cause: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }) });
    expect(describeError(error)).toBe('Error: fetch failed; cause: Error (ECONNREFUSED): refused');
    const circular = new Error('loop');
    circular.cause = circular;
    expect(describeError(circular)).toBe('Error: loop');
  });
});
