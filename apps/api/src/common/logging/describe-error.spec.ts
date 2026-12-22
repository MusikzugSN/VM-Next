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

  it('names the column or check of a database error, but no values', () => {
    const databaseError = (code: string, sqlMessage: string) => describeError(Object.assign(new Error(sqlMessage), { code, sqlMessage }));
    expect(databaseError('ER_DATA_TOO_LONG', "Data too long for column 'name' at row 1")).toBe('ER_DATA_TOO_LONG (name)');
    expect(databaseError('ER_BAD_NULL_ERROR', "Column 'email' cannot be null")).toBe('ER_BAD_NULL_ERROR (email)');
    expect(databaseError('ER_CHECK_CONSTRAINT_VIOLATED', "Check constraint 'roles_chk' is violated.")).toBe('ER_CHECK_CONSTRAINT_VIOLATED (roles_chk)');
    expect(databaseError('ER_TRUNCATED_WRONG_VALUE', "Incorrect date value: 'for column 'Geheim' at row 1' for column 'birth_date' at row 1")).toBe('ER_TRUNCATED_WRONG_VALUE (birth_date)');
  });

  it('masks addresses with an apostrophe, encoded ones and those that look like a stack line', () => {
    expect(describeError(new Error("o'neill@example.org"))).toBe('Error: ***@example.org');
    expect(describeError(new Error('GET /users?email=anna%40example.org'))).toBe('Error: GET ***%40example.org');
    expect(describeErrorWithStack(new Error('first\n   at anna@example.org'))).not.toContain('anna');
  });

  it('describes the parts of an aggregate error and object causes', () => {
    expect(describeError(new AggregateError([new Error('refused 10.0.0.1'), new Error('refused 10.0.0.2')], 'all failed'))).toBe('AggregateError: all failed [Error: refused 10.0.0.1; Error: refused 10.0.0.2]');
    expect(describeError(new Error('login', { cause: { error: 'invalid_client', error_description: 'Anna' } }))).toBe('Error: login; cause: invalid_client');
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
