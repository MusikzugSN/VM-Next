import type { LimitBreach } from '@vm-web/shared';

import { isApiProblem } from '../../../core/api/api-problem';

export function limitBreachesOf(error: unknown): LimitBreach[] | null {
  if (!isApiProblem(error) || error.code !== 'membership-limit-exceeded') return null;
  return error.errors.flatMap((e) => {
    const breach = e.path.replace('/occupancy/', '');
    return breach === 'adults' || breach === 'children' || breach === 'persons' ? [breach as LimitBreach] : [];
  });
}
