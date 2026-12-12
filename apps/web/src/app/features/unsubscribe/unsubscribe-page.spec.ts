import { registerLocaleData } from '@angular/common';
import localeDe from '@angular/common/locales/de';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';

import global from '../../../../public/translate/de-DE/global.json';
import unsubscribe from '../../../../public/translate/de-DE/unsubscribe.scope.json';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem } from '../../core/api/api-problem';
import { BrandingStore } from '../../core/branding/branding.store';
import { UnsubscribePage } from './unsubscribe-page';

registerLocaleData(localeDe);

async function render(answer: 'ok' | 'invalid') {
  const posts: unknown[] = [];
  const api = {
    get: () => of({}),
    post: (_url: string, body: unknown) => {
      posts.push(body);
      return answer === 'ok' ? of({ unsubscribedOn: '2026-12-02' }) : throwError(() => new ApiProblem(404, 'not-found'));
    },
  };
  await TestBed.configureTestingModule({
    imports: [
      UnsubscribePage,
      TranslocoTestingModule.forRoot({
        langs: { 'de-DE': global, 'unsubscribe/de-DE': unsubscribe },
        translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
        preloadLangs: true,
      }),
    ],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: api },
      { provide: LOCALE_ID, useValue: 'de-DE' },
      { provide: BrandingStore, useValue: { clubName: () => 'MV Harmonie', logoUrl: () => null, initials: () => 'MH', branding: () => null, loading: () => false } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(UnsubscribePage);
  fixture.componentRef.setInput('token', 'a'.repeat(32));
  await fixture.whenStable();
  return { fixture, posts, el: fixture.nativeElement as HTMLElement };
}

describe('UnsubscribePage (V-45)', () => {
  it('unsubscribes only after the click', async () => {
    const { el, fixture, posts } = await render('ok');
    expect(posts).toEqual([]);
    el.querySelector('button')?.click();
    await fixture.whenStable();
    expect(posts).toEqual([{ token: 'a'.repeat(32) }]);
    expect(el.textContent).toContain('Seit dem 02.12.2026 bekommst du keine Rundmails mehr.');
  });

  it('tells when the link is not valid', async () => {
    const { el, fixture } = await render('invalid');
    el.querySelector('button')?.click();
    await fixture.whenStable();
    expect(el.querySelector('h1')?.textContent).toBe('Link ungültig');
  });
});
