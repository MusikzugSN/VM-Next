import { provideHttpClient, withFetch, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, TitleStrategy, withComponentInputBinding, withInMemoryScrolling, withNavigationErrorHandler } from '@angular/router';

import { provideZard } from '@vm-web/ui/zard/core/provider/providezard';

import { appRoutes } from './app.routes';
import { problemInterceptor } from './core/api/problem.interceptor';
import { provideI18n } from './core/i18n/i18n';
import { reportMissingPage } from './core/layout/page-load.store';
import { AppTitleStrategy } from './core/layout/page';
import { provideActionIcons } from './shared/ui/action-icons';

registerLocaleData(localeDe);

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: LOCALE_ID, useValue: 'de-DE' },
    provideBrowserGlobalErrorListeners(),
    provideRouter(appRoutes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' }), withNavigationErrorHandler(reportMissingPage)),
    { provide: TitleStrategy, useClass: AppTitleStrategy },
    provideHttpClient(
      withFetch(),
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
      withInterceptors([problemInterceptor]),
    ),
    provideZard(),
    provideActionIcons(),
    ...provideI18n(),
  ],
};
