import type { Route } from '@angular/router';
import { provideTranslocoScope } from '@jsverse/transloco';
import { APP_ROUTES, childSegment, DEFAULT_APP_PATH } from '@vm-web/shared';

import { authGuard, guestGuard, memberGuard } from './core/auth/guards';
import { page } from './core/layout/page';

export const appRoutes: Route[] = [
  {
    path: childSegment(APP_ROUTES.login, '/'),
    canActivate: [guestGuard],
    providers: [provideTranslocoScope('auth')],
    ...page('pages.login'),
    loadComponent: () => import('./features/auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: childSegment(APP_ROUTES.blocked, '/'),
    providers: [provideTranslocoScope('auth')],
    ...page('auth.blocked.title'),
    loadComponent: () => import('./features/auth/blocked-page').then((m) => m.BlockedPage),
  },
  ...(['imprint', 'privacy'] as const).map((document) => ({
    path: childSegment(APP_ROUTES[document], '/'),
    ...page(`legal.${document}`),
    data: { ...page(`legal.${document}`).data, document },
    providers: [provideTranslocoScope('legal')],
    loadComponent: () => import('./features/legal/legal-page').then((m) => m.LegalPage),
  })),
  ...([APP_ROUTES.consentCode, APP_ROUTES.consentCodeForm] as const).map((path) => ({
    path: childSegment(path, '/'),
    ...page('pages.consentCode'),
    providers: [provideTranslocoScope('consent')],
    loadComponent: () => import('./features/consent-code/consent-code-page').then((m) => m.ConsentCodePage),
  })),
  {
    path: childSegment(APP_ROUTES.join, '/'),
    ...page('pages.join'),
    providers: [provideTranslocoScope('join')],
    loadComponent: () => import('./features/join/join-page').then((m) => m.JoinPage),
  },
  {
    path: childSegment(APP_ROUTES.joinConfirm, '/'),
    ...page('pages.join'),
    providers: [provideTranslocoScope('join')],
    loadComponent: () => import('./features/join/join-confirm-page').then((m) => m.JoinConfirmPage),
  },
  {
    path: childSegment(APP_ROUTES.unsubscribe, '/'),
    ...page('pages.unsubscribe'),
    providers: [provideTranslocoScope('unsubscribe')],
    loadComponent: () => import('./features/unsubscribe/unsubscribe-page').then((m) => m.UnsubscribePage),
  },
  {
    path: childSegment(APP_ROUTES.dependencies, '/'),
    ...page('legal.dependencies'),
    providers: [provideTranslocoScope('legal')],
    loadComponent: () => import('./features/legal/dependencies-page').then((m) => m.DependenciesPage),
  },
  {
    path: '',
    loadComponent: () => import('./core/layout/app-shell').then((m) => m.AppShell),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: childSegment(DEFAULT_APP_PATH, '/') },
      {
        path: childSegment(APP_ROUTES.me.root, '/'),
        canActivate: [memberGuard],
        loadChildren: () => import('./features/me/me.routes').then((m) => m.ME_ROUTES),
      },
      {
        path: childSegment(APP_ROUTES.library.root, '/'),
        loadChildren: () => import('./features/library/library.routes').then((m) => m.LIBRARY_ROUTES),
      },
      {
        path: childSegment(APP_ROUTES.print.root, '/'),
        canActivate: [memberGuard],
        loadChildren: () => import('./features/print/print.routes').then((m) => m.PRINT_ROUTES),
      },
      {
        path: childSegment(APP_ROUTES.members.root, '/'),
        loadChildren: () => import('./features/members/members.routes').then((m) => m.MEMBERS_ROUTES),
      },
      {
        path: childSegment(APP_ROUTES.accounting.root, '/'),
        loadChildren: () => import('./features/accounting/accounting.routes').then((m) => m.ACCOUNTING_ROUTES),
      },
      {
        path: childSegment(APP_ROUTES.system.root, '/'),
        loadChildren: () => import('./features/system/system.routes').then((m) => m.SYSTEM_ROUTES),
      },
      { path: childSegment(APP_ROUTES.forbidden, '/'), ...page('pages.forbidden.title'), loadComponent: () => import('./features/errors/error-pages').then((m) => m.ForbiddenPage) },
      { path: '**', ...page('pages.notFound.title'), loadComponent: () => import('./features/errors/error-pages').then((m) => m.NotFoundPage) },
    ],
  },
];
