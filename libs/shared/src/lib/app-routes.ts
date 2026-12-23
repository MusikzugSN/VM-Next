export const APP_ROUTES = {
  login: '/login',
  blocked: '/blocked',
  dependencies: '/dependencies',
  forbidden: '/forbidden',
  imprint: '/impressum',
  privacy: '/datenschutz',
  consentCode: '/einwilligung',
  consentCodeForm: '/einwilligung/:code',
  join: '/aufnahme',
  joinConfirm: '/aufnahme/bestaetigen/:token',
  unsubscribe: '/abbestellen/:token',

  me: {
    root: '/me',
    folders: '/me/folders',
    folder: '/me/folders/:folderId',
    events: '/me/events',
    event: '/me/events/:eventId',
    tags: '/me/tags',
    clubTag: '/me/tags/club/:tagId',
    personalTag: '/me/tags/personal/:tagId',
    score: '/me/scores/:scoreId',
    uploads: '/me/uploads',
    claims: '/me/claims',
    newClaim: '/me/claims/new',
    claim: '/me/claims/:claimId',
    profile: '/me/profile',
  },

  library: {
    root: '/library',
    scores: '/library/scores',
    newScore: '/library/scores/new',
    importScores: '/library/scores/import',
    score: '/library/scores/:scoreId',
    review: '/library/review',
    reviewUpload: '/library/review/:uploadId',
    folders: '/library/folders',
    folder: '/library/folders/:folderId',
    events: '/library/events',
    event: '/library/events/:eventId',
    tags: '/library/tags',
    voices: '/library/voices',
    printSetup: '/library/print-setup',
    printSetupEnsemble: '/library/print-setup/:ensembleId',
  },

  print: {
    root: '/print',
  },

  system: {
    root: '/system',
    users: '/system/users',
    user: '/system/users/:userId',
    ensembles: '/system/ensembles',
    ensemble: '/system/ensembles/:ensembleId',
    roles: '/system/roles',
    role: '/system/roles/:roleId',
    settings: '/system/settings',
  },

  members: {
    root: '/members',
    settings: '/members/settings',
    create: '/members/new',
    tasks: '/members/tasks',
    taskRequests: '/members/tasks/requests',
    taskViolations: '/members/tasks/violations',
    taskDataQuality: '/members/tasks/data-quality',
    taskDeadlines: '/members/tasks/deadlines',
    taskHonors: '/members/tasks/honors',
    taskForms: '/members/tasks/forms',
    archive: '/members/archive',
    audit: '/members/audit',
    import: '/members/import',
    reports: '/members/reports',
    report: '/members/reports/:report',
    mailing: '/members/mailing',
    membership: '/members/memberships/:membershipId',
    member: '/members/:memberId',
  },

  accounting: {
    root: '/accounting',
    entries: '/accounting/entries',
    entry: '/accounting/entries/:entryId',
    receipts: '/accounting/receipts',
    claims: '/accounting/claims',
    claim: '/accounting/claims/:claimId',
    accounts: '/accounting/accounts',
    reports: '/accounting/reports',
    closing: '/accounting/closing',
    audit: '/accounting/audit',
    settings: '/accounting/settings',
  },
} as const;

export const DEFAULT_APP_PATH = APP_ROUTES.me.root;
export const LOGGED_OUT_PATH = `${APP_ROUTES.login}?loggedOut=1`;

export const APP_QUERY = {
  returnTo: 'returnTo',
  error: 'error',
  loggedOut: 'loggedOut',
  tab: 'tab',
  account: 'account',
} as const;

type Leaves<T> = T extends string ? T : { [K in keyof T]: Leaves<T[K]> }[keyof T];
export type AppPath = Leaves<typeof APP_ROUTES>;

export type PathParams<P extends string> = P extends `${string}:${infer Name}/${infer Rest}`
  ? { [K in Name | keyof PathParams<`/${Rest}`>]: string }
  : P extends `${string}:${infer Name}`
    ? { [K in Name]: string }
    : Record<string, never>;

type QueryValue = string | number | boolean | null | undefined;

export function appPath<P extends AppPath>(
  template: P,
  params: PathParams<P> = {} as PathParams<P>,
  query: Record<string, QueryValue> = {},
): string {
  const values = params as Record<string, string>;
  const path = template.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${template}`);
    return encodeURIComponent(value);
  });
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

export function childSegment(path: AppPath, parent: AppPath | '/'): string {
  if (parent === '/') return path.slice(1);
  if (path === parent) return '';
  if (!path.startsWith(`${parent}/`)) throw new Error(`${path} is not below ${parent}`);
  return path.slice(parent.length + 1);
}
