import { APP_ROUTES, type Permission } from '@vm-web/shared';

export type NavAccess = { member: true } | { admin: true } | { anyOf: readonly Permission[] };

export interface NavItem {
  readonly labelKey: string;
  readonly path: string;
  readonly icon: string;
  readonly access: NavAccess;
  readonly exact?: boolean;
  readonly activeFor?: readonly string[];
  readonly inactiveFor?: readonly string[];
  readonly badge?: 'review' | 'member-checks';
}

export interface NavSection {
  readonly labelKey: string;
  readonly items: readonly NavItem[];
}

export interface NavCheck {
  readonly isMember: boolean;
  readonly can: (permission: Permission) => boolean;
  readonly isAdmin?: boolean;
}

export type NavContext = 'me' | 'library';

const member: NavAccess = { member: true };
const anyOf = (...permissions: Permission[]): NavAccess => ({ anyOf: permissions });

const meStart: NavItem = {
  labelKey: 'nav.me.start',
  path: APP_ROUTES.me.root,
  icon: 'lucideHouse',
  access: member,
  exact: true,
  activeFor: ['/me/scores/'],
};
const meFolders: NavItem = { labelKey: 'nav.me.folders', path: APP_ROUTES.me.folders, icon: 'lucideFolderOpen', access: member };
const meEvents: NavItem = { labelKey: 'nav.me.events', path: APP_ROUTES.me.events, icon: 'lucideCalendar', access: member };
const meProfile: NavItem = { labelKey: 'nav.me.profile', path: APP_ROUTES.me.profile, icon: 'lucideUser', access: member };

const libraryScores: NavItem = {
  labelKey: 'nav.library.scores',
  path: APP_ROUTES.library.scores,
  icon: 'lucideMusic',
  access: anyOf('score.view'),
};
const libraryReview: NavItem = {
  labelKey: 'nav.library.review',
  path: APP_ROUTES.library.review,
  icon: 'lucideClock',
  access: anyOf('sheet.approve'),
  badge: 'review',
};
const libraryFolders: NavItem = {
  labelKey: 'nav.library.folders',
  path: APP_ROUTES.library.folders,
  icon: 'lucideFolderCog',
  access: anyOf('folder.view'),
};
const libraryEvents: NavItem = {
  labelKey: 'nav.library.events',
  path: APP_ROUTES.library.events,
  icon: 'lucideCalendarCog',
  access: anyOf('event.view'),
};

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    labelKey: 'nav.me.section',
    items: [
      meStart,
      meFolders,
      meEvents,
      { labelKey: 'nav.me.tags', path: APP_ROUTES.me.tags, icon: 'lucideTag', access: member },
      { labelKey: 'nav.me.uploads', path: APP_ROUTES.me.uploads, icon: 'lucideUpload', access: member },
      meProfile,
    ],
  },
  {
    labelKey: 'nav.library.section',
    items: [
      libraryScores,
      libraryReview,
      libraryFolders,
      libraryEvents,
      { labelKey: 'nav.library.tags', path: APP_ROUTES.library.tags, icon: 'lucideTags', access: anyOf('tag.view') },
      { labelKey: 'nav.library.voices', path: APP_ROUTES.library.voices, icon: 'lucideMusic2', access: anyOf('voice.view') },
    ],
  },
  {
    labelKey: 'nav.members.section',
    items: [
      {
        labelKey: 'nav.members.list',
        path: APP_ROUTES.members.root,
        icon: 'lucideContact',
        access: anyOf('member.read'),
        inactiveFor: [APP_ROUTES.members.settings, APP_ROUTES.members.checks, APP_ROUTES.members.honors, APP_ROUTES.members.requests, APP_ROUTES.members.archive, APP_ROUTES.members.audit, APP_ROUTES.members.forms, APP_ROUTES.members.import, APP_ROUTES.members.reports, APP_ROUTES.members.mailing],
      },
      { labelKey: 'nav.members.requests', path: APP_ROUTES.members.requests, icon: 'lucideInbox', access: anyOf('member.write', 'member.applications') },
      { labelKey: 'nav.members.honors', path: APP_ROUTES.members.honors, icon: 'lucideAward', access: anyOf('member.read') },
      { labelKey: 'nav.members.checks', path: APP_ROUTES.members.checks, icon: 'lucideClipboardCheck', access: anyOf('member.write'), badge: 'member-checks' },
      { labelKey: 'nav.members.forms', path: APP_ROUTES.members.forms, icon: 'lucideFileText', access: anyOf('member.write') },
      { labelKey: 'nav.members.import', path: APP_ROUTES.members.import, icon: 'lucideFileUp', access: anyOf('member.write') },
      { labelKey: 'nav.members.reports', path: APP_ROUTES.members.reports, icon: 'lucideChartColumn', access: anyOf('member.reports') },
      { labelKey: 'nav.members.mailing', path: APP_ROUTES.members.mailing, icon: 'lucideMail', access: anyOf('member.reports') },
      { labelKey: 'nav.members.archive', path: APP_ROUTES.members.archive, icon: 'lucideArchive', access: anyOf('member.read') },
      { labelKey: 'nav.members.audit', path: APP_ROUTES.members.audit, icon: 'lucideScrollText', access: { admin: true } },
      { labelKey: 'nav.members.settings', path: APP_ROUTES.members.settings, icon: 'lucideUserCog', access: anyOf('member.settings') },
    ],
  },
  {
    labelKey: 'nav.print.section',
    items: [{ labelKey: 'nav.print.history', path: APP_ROUTES.print.root, icon: 'lucidePrinter', access: member }],
  },
  {
    labelKey: 'nav.system.section',
    items: [
      { labelKey: 'nav.system.users', path: APP_ROUTES.system.users, icon: 'lucideUsers', access: anyOf('user.view') },
      { labelKey: 'nav.system.ensembles', path: APP_ROUTES.system.ensembles, icon: 'lucideNetwork', access: anyOf('ensemble.view') },
      { labelKey: 'nav.system.roles', path: APP_ROUTES.system.roles, icon: 'lucideShieldCheck', access: anyOf('role.view') },
      {
        labelKey: 'nav.system.settings',
        path: APP_ROUTES.system.settings,
        icon: 'lucideSettings',
        access: anyOf('config.view', 'config.edit', 'score.edit'),
      },
    ],
  },
];

const backToMe: NavItem = { labelKey: 'nav.me.section', path: APP_ROUTES.me.root, icon: 'lucideHouse', access: member, exact: true };

export const MOBILE_NAV: Readonly<Record<NavContext, readonly NavItem[]>> = {
  me: [meStart, meFolders, meEvents, meProfile],
  library: [
    backToMe,
    libraryScores,
    libraryReview,
    { ...libraryFolders, labelKey: 'nav.me.folders' },
    { ...libraryEvents, labelKey: 'nav.me.events' },
  ],
};

function pathOf(url: string): string {
  return url.split(/[?#]/)[0];
}

export function navContext(url: string): NavContext {
  const path = pathOf(url);
  const library = APP_ROUTES.library.root;
  return path === library || path.startsWith(`${library}/`) ? 'library' : 'me';
}

export function mobileNavFor(url: string, check: NavCheck): readonly NavItem[] {
  if (navContext(url) === 'me') return MOBILE_NAV.me;
  const allowed = MOBILE_NAV.library.filter((item) => item === backToMe || canSee(item.access, check));
  return allowed.length > 1 ? allowed : MOBILE_NAV.me;
}

export function isActive(item: NavItem, url: string): boolean {
  const path = pathOf(url);
  if (item.inactiveFor?.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return false;
  if (item.activeFor?.some((prefix) => path.startsWith(prefix))) return true;
  return item.exact ? path === item.path : path === item.path || path.startsWith(`${item.path}/`);
}

export function canSee(access: NavAccess, check: NavCheck): boolean {
  if ('member' in access) return check.isMember;
  if ('admin' in access) return check.isAdmin === true;
  return access.anyOf.some((permission) => check.can(permission));
}
