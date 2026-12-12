import { SEARCH_MAX } from '@vm-web/shared';

export function searchTooLong(text: string): boolean {
  return text.trim().length > SEARCH_MAX;
}

export function searchTerm(text: string): string {
  return searchTooLong(text) ? '' : text.trim();
}
