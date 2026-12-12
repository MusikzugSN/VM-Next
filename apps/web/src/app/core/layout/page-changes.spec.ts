import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { pageChanges } from './page-changes';

describe('pageChanges', () => {
  it('reports another page, but not the first one nor a changed search or fragment', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const router = TestBed.inject(Router);
    const pages: string[] = [];
    pageChanges(router).subscribe((page) => pages.push(page));

    for (const url of ['/library/scores', '/library/scores?q=c', '/library/scores?q=ca', '/library/scores?q=ca#main']) await router.navigateByUrl(url);
    expect(pages).toEqual([]);

    await router.navigateByUrl('/library/scores/1');
    await router.navigateByUrl('/library/scores?q=ca');
    expect(pages).toEqual(['/library/scores/1', '/library/scores']);
  });
});
