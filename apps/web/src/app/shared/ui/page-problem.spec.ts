import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';

import global from '../../../../public/translate/de-DE/global.json';
import { ApiProblem } from '../../core/api/api-problem';
import { PageProblem } from './page-problem';

const retried = vi.fn();

function render(error: ApiProblem, notFoundKey?: string): HTMLElement {
  TestBed.configureTestingModule({
    imports: [PageProblem, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    providers: [provideRouter([])],
  });
  const fixture = TestBed.createComponent(PageProblem);
  fixture.componentRef.setInput('error', error);
  fixture.componentRef.setInput('backPath', '/me/folders');
  fixture.componentRef.setInput('backKey', 'nav.me.folders');
  fixture.componentInstance.retry.subscribe(retried);
  if (notFoundKey) fixture.componentRef.setInput('notFoundKey', notFoundKey);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PageProblem', () => {
  it('names the missing element', () => {
    const el = render(new ApiProblem(404, 'not-found'), 'pages.notFound.titles.folder');
    expect(el.querySelector('h1')?.textContent).toBe('Mappe nicht gefunden');
    expect(el.querySelector('a')?.textContent).toBe('Mappen');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/me/folders');
    expect(el.querySelector('button')).toBeNull();
  });

  it('treats an invalid id in the address as not found', () => {
    const el = render(new ApiProblem(400, 'validation-failed', [{ path: '/params/folderId', code: 'invalid_format' }]), 'pages.notFound.titles.folder');
    expect(el.querySelector('h1')?.textContent).toBe('Mappe nicht gefunden');
    expect(el.textContent).not.toContain('markierten Felder');
  });

  it.each([new ApiProblem(500, 'internal-error'), new ApiProblem(0, 'network-error')])('offers to retry after %s', (error) => {
    retried.mockClear();
    render(error).querySelector('button')?.click();
    expect(retried).toHaveBeenCalledOnce();
  });

  it('keeps the general title for other problems', () => {
    expect(render(new ApiProblem(500, 'internal-error'), 'pages.notFound.titles.folder').querySelector('h1')?.textContent).toBe('Ein Fehler ist aufgetreten');
  });
});
