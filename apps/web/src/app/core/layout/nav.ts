import { APP_ROUTES, type Permission } from '@vm-web/shared';

export type NavAccess = { member: true } | { claims: true } | { admin: true } | { anyOf: readonly Permission[] };

export interface NavItem {
  readonly labelKey: string;
  readonly path: string;
  readonly icon: string;
  readonly access: NavAccess;
  readonly exact?: boolean;
  readonly activeFor?: readonly string[];
  readonly inactiveFor?: readonly string[];
  readonly badge?: 'review' | 'member-tasks' | 'accounting-drafts' | 'accounting-receipts' | 'accounting-claims';
}

export interface NavSection {
  readonly labelKey: string;
  readonly items: readonly NavItem[];
}

export interface NavCheck {
  readonly isMember: boolean;
  readonly can: (permission: Permission) => boolean;
  readonly isAdmin?: boolean;
  readonly canClaim?: boolean;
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
  icon: 'lucideFolderOpen',
  access: anyOf('folder.view'),
};
const libraryEvents: NavItem = {
  labelKey: 'nav.library.events',
  path: APP_ROUTES.library.events,
  icon: 'lucideCalendar',
  access: anyOf('event.view'),
};

export const ACCOUNTING_READ: readonly Permission[] = ['accounting.view', 'accounting.close', 'accounting.audit'];

export const NAV_SECTIONS: readonly NavSection[] = [
  {
    labelKey: 'nav.me.section',
    items: [
      meStart,
      meFolders,
      meEvents,
      { labelKey: 'nav.me.tags', path: APP_ROUTES.me.tags, icon: 'lucideTag', access: member },
      { labelKey: 'nav.me.uploads', path: APP_ROUTES.me.uploads, icon: 'lucideUpload', access: member },
      { labelKey: 'nav.me.claims', path: APP_ROUTES.me.claims, icon: 'lucideHandCoins', access: { claims: true } },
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
      { labelKey: 'nav.library.printSetup', path: APP_ROUTES.library.printSetup, icon: 'lucideRuler', access: anyOf('ensemble.print-setup', 'ensemble.edit') },
    ],
  },
  {
    labelKey: 'nav.members.section',
    items: [
      { labelKey: 'nav.members.tasks', path: APP_ROUTES.members.tasks, icon: 'lucideClipboardCheck', access: anyOf('member.write', 'member.applications'), badge: 'member-tasks' },
      {
        labelKey: 'nav.members.list',
        path: APP_ROUTES.members.root,
        icon: 'lucideContact',
        access: anyOf('member.read'),
        inactiveFor: [APP_ROUTES.members.settings, APP_ROUTES.members.tasks, APP_ROUTES.members.archive, APP_ROUTES.members.audit, APP_ROUTES.members.reports, APP_ROUTES.members.mailing],
      },
      { labelKey: 'nav.members.reports', path: APP_ROUTES.members.reports, icon: 'lucideChartColumn', access: anyOf('member.reports') },
      { labelKey: 'nav.members.mailing', path: APP_ROUTES.members.mailing, icon: 'lucideMail', access: anyOf('member.reports') },
      { labelKey: 'nav.members.archive', path: APP_ROUTES.members.archive, icon: 'lucideArchive', access: anyOf('member.read') },
      { labelKey: 'nav.members.audit', path: APP_ROUTES.members.audit, icon: 'lucideScrollText', access: { admin: true } },
      { labelKey: 'nav.members.settings', path: APP_ROUTES.members.settings, icon: 'lucideBookMarked', access: anyOf('member.settings-read') },
    ],
  },
  {
    labelKey: 'nav.accounting.section',
    items: [
      { labelKey: 'nav.accounting.overview', path: APP_ROUTES.accounting.root, icon: 'lucideLandmark', access: anyOf(...ACCOUNTING_READ), exact: true },
      { labelKey: 'nav.accounting.entries', path: APP_ROUTES.accounting.entries, icon: 'lucideNotebookText', access: anyOf(...ACCOUNTING_READ), badge: 'accounting-drafts' },
      { labelKey: 'nav.accounting.receipts', path: APP_ROUTES.accounting.receipts, icon: 'lucideReceiptText', access: anyOf('accounting.receipts', ...ACCOUNTING_READ), badge: 'accounting-receipts' },
      { labelKey: 'nav.accounting.claims', path: APP_ROUTES.accounting.claims, icon: 'lucideHandCoins', access: anyOf(...ACCOUNTING_READ), badge: 'accounting-claims' },
      { labelKey: 'nav.accounting.accounts', path: APP_ROUTES.accounting.accounts, icon: 'lucideWallet', access: anyOf(...ACCOUNTING_READ) },
      { labelKey: 'nav.accounting.reports', path: APP_ROUTES.accounting.reports, icon: 'lucideChartPie', access: anyOf(...ACCOUNTING_READ) },
      { labelKey: 'nav.accounting.closing', path: APP_ROUTES.accounting.closing, icon: 'lucideCalendarCheck', access: anyOf('accounting.close', 'accounting.audit') },
      { labelKey: 'nav.accounting.audit', path: APP_ROUTES.accounting.audit, icon: 'lucideSearchCheck', access: anyOf(...ACCOUNTING_READ) },
      { labelKey: 'nav.accounting.settings', path: APP_ROUTES.accounting.settings, icon: 'lucideSettings', access: anyOf('accounting.settings') },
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
      { labelKey: 'nav.system.ensembles', path: APP_ROUTES.system.ensembles, icon: 'lucideNetwork', access: anyOf('ensemble.view', 'member.view') },
      { labelKey: 'nav.system.roles', path: APP_ROUTES.system.roles, icon: 'lucideShieldCheck', access: anyOf('role.view') },
      {
        labelKey: 'nav.system.settings',
        path: APP_ROUTES.system.settings,
        icon: 'lucideSettings',
        access: anyOf('config.view', 'config.edit', 'member.settings'),
      },
    ],
  },
];

const backToMe: NavItem = { labelKey: 'nav.me.start', path: APP_ROUTES.me.root, icon: 'lucideHouse', access: member, exact: true };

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

export function navPathOf(url: string): string {
  const path = pathOf(url);
  if (!path.startsWith(`${APP_ROUTES.me.root}/scores/`)) return path;
  const query = new URLSearchParams(url.split('#')[0].split('?')[1]);
  const [folderId, eventId] = [query.get('folderId'), query.get('eventId')];
  if (folderId) return `${APP_ROUTES.me.folders}/${folderId}`;
  if (eventId) return `${APP_ROUTES.me.events}/${eventId}`;
  return path;
}

export function sectionPathFor(sectionKey: string | undefined, preferred: string | undefined, check: NavCheck): string | undefined {
  const section = NAV_SECTIONS.find(({ labelKey }) => labelKey === sectionKey);
  if (!section) return preferred;
  const visible = section.items.filter((item) => canSee(item.access, check));
  return (visible.find(({ path }) => path === preferred) ?? visible[0])?.path;
}

export function isMyArea(url: string): boolean {
  const path = pathOf(url);
  const me = APP_ROUTES.me.root;
  return path === me || path.startsWith(`${me}/`);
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
  const path = navPathOf(url);
  if (item.inactiveFor?.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return false;
  if (item.activeFor?.some((prefix) => path.startsWith(prefix))) return true;
  return item.exact ? path === item.path : path === item.path || path.startsWith(`${item.path}/`);
}

export function canSee(access: NavAccess, check: NavCheck): boolean {
  if ('member' in access) return check.isMember;
  if ('claims' in access) return check.canClaim === true;
  if ('admin' in access) return check.isAdmin === true;
  return access.anyOf.some((permission) => check.can(permission));
}
