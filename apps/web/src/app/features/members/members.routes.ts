import type { Route, Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { APP_ROUTES, type AppPath } from '@vm-web/shared';

import { adminGuard, requirePermission } from '../../core/auth/guards';
import { guardedPageFactory, type Crumb } from '../../core/layout/page';
import type { CheckSection } from './checks/check-section';

const r = APP_ROUTES.members;
const section = { key: 'nav.members.section', path: r.root };
const list: Crumb = { key: 'nav.members.list', path: r.root };
const reports: Crumb = { key: 'nav.members.reports', path: r.reports };
const tasks: Crumb = { key: 'nav.members.tasks', path: r.tasks };
const parents: Partial<Record<AppPath, Crumb>> = { [r.create]: list, [r.import]: list, [r.member]: list, [r.membership]: list, [r.report]: reports, [r.taskRequests]: tasks, [r.taskViolations]: tasks, [r.taskDataQuality]: tasks, [r.taskDeadlines]: tasks, [r.taskHonors]: tasks, [r.taskForms]: tasks };
const membersPage = guardedPageFactory(r.root, section, parents);
const checks = () => import('./checks/member-checks-page').then((m) => m.MemberChecksPage);
const withSection = (route: Route, checkSection: CheckSection): Route => ({ ...route, data: { ...route.data, section: checkSection } });

export const MEMBERS_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('members')],
    children: [
      membersPage(r.root, 'nav.members.list', requirePermission('member.read'), () => import('./list/members-page').then((m) => m.MembersPage)),
      membersPage(r.settings, 'nav.members.settings', requirePermission('member.settings-read'), () =>
        import('./settings/member-settings-page').then((m) => m.MemberSettingsPage),
      ),
      membersPage(r.create, 'pages.newMember', requirePermission('member.create'), () => import('./create/member-create-page').then((m) => m.MemberCreatePage)),
      membersPage(r.tasks, 'pages.memberTasks', requirePermission('member.write', 'member.applications'), () => import('./tasks/tasks-page').then((m) => m.TasksPage)),
      membersPage(r.taskRequests, 'pages.memberRequests', requirePermission('member.write', 'member.applications'), () => import('./requests/requests-page').then((m) => m.RequestsPage)),
      withSection(membersPage(r.taskViolations, 'pages.memberViolations', requirePermission('member.write'), checks), 'violations'),
      withSection(membersPage(r.taskDataQuality, 'pages.memberDataQuality', requirePermission('member.write'), checks), 'data-quality'),
      withSection(membersPage(r.taskDeadlines, 'pages.memberDeadlines', requirePermission('member.write'), checks), 'deadlines'),
      membersPage(r.taskHonors, 'pages.memberHonors', requirePermission('member.read'), () => import('./honors/honors-page').then((m) => m.HonorsPage)),
      membersPage(r.archive, 'pages.memberArchive', requirePermission('member.read'), () => import('./archive/archive-page').then((m) => m.ArchivePage)),
      membersPage(r.audit, 'pages.memberAudit', adminGuard, () => import('./audit/audit-page').then((m) => m.AuditPage)),
      membersPage(r.taskForms, 'pages.memberForms', requirePermission('member.write'), () => import('./forms/forms-page').then((m) => m.FormsPage)),
      membersPage(r.reports, 'pages.memberReports', requirePermission('member.reports'), () => import('./reports/reports-page').then((m) => m.ReportsPage)),
      membersPage(r.report, 'pages.memberReports', requirePermission('member.reports'), () => import('./reports/reports-page').then((m) => m.ReportsPage)),
      membersPage(r.mailing, 'pages.memberMailing', requirePermission('member.reports'), () => import('./mailing/mailing-page').then((m) => m.MailingPage)),
      membersPage(r.import, 'pages.memberImport', requirePermission('member.create', 'member.write'), () => import('./import/import-page').then((m) => m.ImportPage)),
      membersPage(r.membership, 'pages.membership', requirePermission('member.read'), () => import('./membership/membership-page').then((m) => m.MembershipPage)),
      membersPage(r.member, 'pages.member', requirePermission('member.read'), () => import('./detail/member-page').then((m) => m.MemberPage)),
    ],
  },
];
