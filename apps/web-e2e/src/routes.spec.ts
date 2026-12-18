import { expect, test } from '@playwright/test';
import { APP_ROUTES } from '@vm-web/shared';

import { allAppPaths, concretePath, fallbackPath, pathPattern, UNKNOWN_ID } from './routes';

test.describe('Routen für den axe-Test', () => {
  test('nimmt jede Route aus APP_ROUTES genau einmal', () => {
    const paths = allAppPaths();
    expect(paths).toContain(APP_ROUTES.members.member);
    expect(paths).toContain(APP_ROUTES.imprint);
    expect(new Set(paths).size).toBe(paths.length);
  });

  test('findet einen konkreten Link und lässt feste Unterseiten aus', () => {
    const links = ['/library/scores/new', '/library/scores/0190a?tab=sheets', '/me'];
    expect(concretePath('/library/scores/:scoreId', links, ['/library/scores/new'])).toBe('/library/scores/0190a');
    expect(concretePath('/members/:memberId', links, [])).toBeNull();
    expect(pathPattern('/me/tags/club/:tagId').test('/me/tags/club/abc')).toBe(true);
    expect(fallbackPath('/members/memberships/:membershipId')).toBe(`/members/memberships/${UNKNOWN_ID}`);
  });
});
