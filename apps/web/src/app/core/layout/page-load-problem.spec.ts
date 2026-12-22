import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withNavigationErrorHandler } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { PageLoadProblem } from './page-load-problem';
import { reportMissingPage } from './page-load.store';

@Component({ template: '' })
class Page {}

describe('PageLoadProblem', () => {
  const assign = vi.fn();

  function setup() {
    const failing = (message: string) => () => Promise.reject(new TypeError(message));
    TestBed.configureTestingModule({
      imports: [PageLoadProblem, TranslocoTestingModule.forRoot({ langs: { 'de-DE': {} }, translocoConfig: { defaultLang: 'de-DE' } })],
      providers: [
        provideRouter(
          [
            { path: 'chrome', loadComponent: failing('Failed to fetch dynamically imported module: /chunk-a.js') },
            { path: 'firefox', loadComponent: failing('error loading dynamically imported module: /chunk-a.js') },
            { path: 'safari', loadComponent: failing('Importing a module script failed.') },
            { path: 'other', loadComponent: failing('something else') },
            { path: 'page', component: Page },
          ],
          withNavigationErrorHandler(reportMissingPage),
        ),
      ],
    });
    const fixture = TestBed.createComponent(PageLoadProblem);
    Object.assign(fixture.componentInstance, { location: { assign } });
    const element = fixture.nativeElement as HTMLElement;
    const go = async (url: string) => {
      await TestBed.inject(Router).navigateByUrl(url).catch(() => undefined);
      fixture.detectChanges();
    };
    return { go, element, alert: () => element.querySelector('[role="alert"]')?.textContent?.trim() };
  }

  beforeEach(() => assign.mockClear());

  it.each(['chrome', 'firefox', 'safari'])('offers to reload when the files of a page are missing (%s)', async (path) => {
    const { go, element, alert } = setup();
    expect(alert()).toBe('');
    await go(`/${path}?tab=a`);
    expect(alert()).toContain('shell.pageLoad.text');
    element.querySelectorAll('button')[1].click();
    expect(assign).toHaveBeenCalledWith(`/${path}?tab=a`);
  });

  it('disappears after the next page and ignores other errors', async () => {
    const { go, alert } = setup();
    await go('/other');
    expect(alert()).toBe('');
    await go('/chrome');
    expect(alert()).not.toBe('');
    await go('/page');
    expect(alert()).toBe('');
  });
});
