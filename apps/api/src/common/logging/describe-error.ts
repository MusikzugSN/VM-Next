import { DrizzleQueryError } from 'drizzle-orm/errors';

const MAX_CAUSES = 5;
const MAX_PARTS = 5;
const WORD = /[^\s<>"(),;:]+/g;
const ENCODED_AT = '%40';

export function maskEmails(text: string): string {
  return text.replace(WORD, (word) => {
    const at = Math.max(word.lastIndexOf('@'), word.lastIndexOf(ENCODED_AT));
    return at > 0 && at < word.length - 1 ? `***${word.slice(at)}` : word;
  });
}

export function describeError(error: unknown): string {
  return causesOf(error).map(describeOne).join('; cause: ');
}

export function describeErrorWithStack(error: unknown): string {
  return [describeError(error), ...(error instanceof Error ? framesOf(error) : [])].join('\n');
}

function framesOf(error: Error): string[] {
  const stack = error.stack ?? '';
  const message = stack.indexOf(error.message);
  const trace = message < 0 ? stack : stack.slice(message + error.message.length);
  return trace.split('\n').filter((line) => /^\s+at /.test(line));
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
  if (isDatabaseError(error)) return `${error.code}${nameIn(error.sqlMessage)}`;
  if (!(error instanceof Error)) return maskEmails(typeof error === 'object' && error !== null ? describeObject(error) : String(error));
  const code = (error as { code?: unknown }).code;
  const parts = error instanceof AggregateError ? ` [${error.errors.slice(0, MAX_PARTS).map((part) => (part instanceof AggregateError ? part.name : describeOne(part))).join('; ')}]` : '';
  return maskEmails(`${error.name}${typeof code === 'string' ? ` (${code})` : ''}: ${error.message}${parts}`);
}

function describeObject(error: object): string {
  const { error: reason, code } = error as { error?: unknown; code?: unknown };
  return [reason, code].filter((part) => typeof part === 'string').join(', ') || 'Object';
}

function isDatabaseError(error: unknown): error is { code: string; sqlMessage: string } {
  return typeof error === 'object' && error !== null && typeof (error as { sqlMessage?: unknown }).sqlMessage === 'string';
}

const NAMES_IN_DATABASE_ERRORS = [
  /for key '([^']+)'$/,
  /CONSTRAINT `([^`]+)`/,
  /^Check constraint '([^']+)'/,
  /^(?:Unknown column|Column|Field) '([^']+)'/,
  /for column '([^']+)' at row \d+$/,
];

function nameIn(sqlMessage: string): string {
  const name = NAMES_IN_DATABASE_ERRORS.map((pattern) => pattern.exec(sqlMessage)?.[1]).find(Boolean);
  return name ? ` (${name})` : '';
}
