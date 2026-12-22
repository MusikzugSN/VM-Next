import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import global from '../../../../public/translate/de-DE/global.json';
import { ApiProblem } from '../../core/api/api-problem';
import { SectionProblem } from './section-problem';

function render(error: ApiProblem, retried = vi.fn()): HTMLElement {
  TestBed.configureTestingModule({ imports: [SectionProblem, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })] });
  const fixture = TestBed.createComponent(SectionProblem);
  fixture.componentRef.setInput('error', error);
  fixture.componentInstance.retry.subscribe(retried);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SectionProblem', () => {
  it('shows the problem without heading and lets the section load again', () => {
    const retried = vi.fn();
    const el = render(new ApiProblem(500, 'internal-error'), retried);
    expect(el.querySelector('h1, h2, h3')).toBeNull();
    expect(el.querySelector('[role="alert"] p')?.textContent).toBe(global.errors['internal-error']);
    el.querySelector('button')?.click();
    expect(retried).toHaveBeenCalledOnce();
  });

  it('offers no retry for something that does not exist', () => {
    expect(render(new ApiProblem(404, 'not-found')).querySelector('button')).toBeNull();
  });
});
