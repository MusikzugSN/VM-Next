import { DrizzleQueryError } from 'drizzle-orm/errors';

const MAX_CAUSES = 5;
const WORD = /[^\s<>"'(),;:]+/g;

export function maskEmails(text: string): string {
  return text.replace(WORD, (word) => {
    const at = word.lastIndexOf('@');
    return at > 0 && at < word.length - 1 ? `***${word.slice(at)}` : word;
  });
}

export function describeError(error: unknown): string {
  return causesOf(error).map(describeOne).join('; cause: ');
}

export function describeErrorWithStack(error: unknown): string {
  const frames = error instanceof Error ? (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line)) : [];
  return [describeError(error), ...frames].join('\n');
}

function causesOf(error: unknown): unknown[] {
  const chain = [error];
  while (chain.length < MAX_CAUSES) {
    const last = chain[chain.length - 1];
    const cause = last instanceof Error ? last.cause : undefined;
    if (cause === undefined || chain.includes(cause)) break;
    chain.push(cause);
  }
  return chain;
}

function describeOne(error: unknown): string {
  if (error instanceof DrizzleQueryError) return `${error.constructor.name}: ${error.query}`;
  if (isDatabaseError(error)) return `${error.code}${constraintOf(error.sqlMessage)}`;
  if (!(error instanceof Error)) return maskEmails(String(error));
  const code = (error as { code?: unknown }).code;
  return maskEmails(`${error.name}${typeof code === 'string' ? ` (${code})` : ''}: ${error.message}`);
}

function isDatabaseError(error: unknown): error is { code: string; sqlMessage: string } {
  return typeof error === 'object' && error !== null && typeof (error as { sqlMessage?: unknown }).sqlMessage === 'string';
}

function constraintOf(sqlMessage: string): string {
  const key = /for key '([^']+)'$/.exec(sqlMessage)?.[1] ?? /CONSTRAINT `([^`]+)`/.exec(sqlMessage)?.[1];
  return key ? ` (${key})` : '';
}
