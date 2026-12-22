import { isApiProblem, type ApiProblem } from '../../core/api/api-problem';

const NOT_FOUND_CODES: readonly string[] = ['not-found', 'folder-not-found', 'event-not-found'];

function hasInvalidParams(error: ApiProblem): boolean {
  return error.code === 'validation-failed' && Object.keys(error.fieldErrors('/params')).length > 0;
}

export function problemCode(error: unknown): string {
  if (!isApiProblem(error)) return 'unknown';
  return hasInvalidParams(error) ? 'not-found' : error.code;
}

export function isNotFound(code: string): boolean {
  return NOT_FOUND_CODES.includes(code);
}
