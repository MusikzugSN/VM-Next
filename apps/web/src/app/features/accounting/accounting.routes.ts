import type { Routes } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { APP_ROUTES, type AppPath } from '@vm-web/shared';

import { requirePermission } from '../../core/auth/guards';
import { ACCOUNTING_READ } from '../../core/layout/nav';
import { guardedPageFactory, type Crumb } from '../../core/layout/page';

const r = APP_ROUTES.accounting;
const section = { key: 'nav.accounting.section', path: r.root };
const parents: Partial<Record<AppPath, Crumb>> = { [r.entry]: { key: 'nav.accounting.entries', path: r.entries }, [r.claim]: { key: 'nav.accounting.claims', path: r.claims } };
const accountingPage = guardedPageFactory(r.root, section, parents);
const reader = requirePermission(...ACCOUNTING_READ);

export const ACCOUNTING_ROUTES: Routes = [
  {
    path: '',
    providers: [provideTranslocoScope('accounting')],
    children: [
      accountingPage(r.root, 'nav.accounting.overview', reader, () => import('./overview/overview-page').then((m) => m.OverviewPage)),
      accountingPage(r.entries, 'nav.accounting.entries', reader, () => import('./entries/entries-page').then((m) => m.EntriesPage)),
      accountingPage(r.entry, 'pages.accountingEntry', reader, () => import('./entries/entry-page').then((m) => m.EntryPage)),
      accountingPage(r.receipts, 'nav.accounting.receipts', requirePermission('accounting.receipts', ...ACCOUNTING_READ), () => import('./receipts/receipts-page').then((m) => m.ReceiptsPage)),
      accountingPage(r.claims, 'nav.accounting.claims', reader, () => import('./claims/claims-page').then((m) => m.ClaimsPage)),
      accountingPage(r.claim, 'pages.claim', reader, () => import('./claims/claim-page').then((m) => m.ClaimPage), { listPath: r.claims }),
      accountingPage(r.accounts, 'nav.accounting.accounts', reader, () => import('./accounts/accounts-page').then((m) => m.AccountsPage)),
      accountingPage(r.reports, 'nav.accounting.reports', reader, () => import('./reports/reports-page').then((m) => m.ReportsPage)),
      accountingPage(r.closing, 'nav.accounting.closing', requirePermission('accounting.close', 'accounting.audit'), () => import('./closing/closing-page').then((m) => m.ClosingPage)),
      accountingPage(r.audit, 'nav.accounting.audit', reader, () => import('./audit/audit-page').then((m) => m.AuditPage)),
      accountingPage(r.settings, 'nav.accounting.settings', requirePermission('accounting.settings'), () => import('./settings/settings-page').then((m) => m.SettingsPage)),
    ],
  },
];
