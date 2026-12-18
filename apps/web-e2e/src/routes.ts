import { APP_ROUTES } from '@vm-web/shared';

export const UNKNOWN_ID = '00000000-0000-7000-8000-000000000000';

type RouteTree = string | { readonly [key: string]: RouteTree };

export function allAppPaths(tree: RouteTree = APP_ROUTES): string[] {
  if (typeof tree === 'string') return [tree];
  return [...new Set(Object.values(tree).flatMap((child) => allAppPaths(child)))];
}

export const hasParams = (path: string): boolean => path.includes('/:');

export function pathPattern(template: string): RegExp {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[A-Za-z]+/g, '[^/?#]+');
  return new RegExp(`^${escaped}$`);
}

export function concretePath(template: string, links: readonly string[], staticPaths: readonly string[]): string | null {
  const pattern = pathPattern(template);
  return links.map((link) => link.split(/[?#]/)[0]).find((link) => pattern.test(link) && !staticPaths.includes(link)) ?? null;
}

export function fallbackPath(template: string): string {
  return template.replace(/:[A-Za-z]+/g, UNKNOWN_ID);
}
