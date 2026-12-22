import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import { TabNav } from './tab-nav';

describe('TabNav', () => {
  it('links every tab, marks the current one and keeps other query parameters', async () => {
    TestBed.configureTestingModule({
      imports: [TabNav, TranslocoTestingModule.forRoot({ langs: { 'de-DE': { due: 'Fällig {{ year }}', done: 'Erledigt' } }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [provideRouter([{ path: '**', children: [] }])],
    });
    await TestBed.inject(Router).navigateByUrl('/honors?tab=done&year=2027&section=rules');
    const fixture = TestBed.createComponent(TabNav);
    fixture.componentRef.setInput('label', 'Ansicht');
    fixture.componentRef.setInput('path', '/honors');
    fixture.componentRef.setInput('current', 'done');
    fixture.componentRef.setInput('tabs', [
      { id: 'due', labelKey: 'due', params: { year: 2027 }, count: 3 },
      { id: 'done', labelKey: 'done', count: 0 },
    ]);
    await fixture.whenStable();
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/honors?year=2027', '/honors?tab=done&year=2027']);
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page']);
    expect(links.map((a) => a.textContent?.trim().replace(/\s+/g, ' '))).toEqual(['Fällig 2027 3', 'Erledigt']);
  });
});
