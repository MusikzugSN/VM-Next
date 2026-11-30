import type { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { APP_ROUTES } from '@vm-web/shared';

import { requirePermission } from '../../core/auth/guards';
import { guardedPageFactory } from '../../core/layout/page';

const r = APP_ROUTES.members;
const section = { key: 'nav.members.section', path: r.settings };
const membersPage = guardedPageFactory(r.root, section, {});

export const MEMBERS_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('members')],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'settings' },
      membersPage(r.settings, 'nav.members.settings', requirePermission('member.settings'), () =>
        import('./settings/member-settings-page').then((m) => m.MemberSettingsPage),
      ),
    ],
  },
];
