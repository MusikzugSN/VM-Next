import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { VmToastService } from '@vm-web/ui';

import global from '../../../../../public/translate/de-DE/global.json';
import library from '../../../../../public/translate/de-DE/library.scope.json';
import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiProblem } from '../../../core/api/api-problem';
import { CreateInEnsembleDialog } from './create-in-ensemble-dialog';

describe('CreateInEnsembleDialog', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('shows a taken name at the name field instead of a snackbar', async () => {
    const toasts = { success: vi.fn(), error: vi.fn(() => 'toast'), dismiss: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [
        CreateInEnsembleDialog,
        TranslocoTestingModule.forRoot({
          langs: { 'de-DE': global, 'library/de-DE': library },
          translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' },
          preloadLangs: true,
        }),
      ],
      providers: [{ provide: VmToastService, useValue: toasts }],
    }).compileComponents();
    const runner = TestBed.inject(ActionRunner);
    const fixture = TestBed.createComponent(CreateInEnsembleDialog);
    fixture.componentRef.setInput('titleKey', 'common.actions.create');
    fixture.componentRef.setInput('ensembles', [{ id: 'e1', name: 'Verein' }]);
    const save = vi.fn(async () => !!(await runner.run(() => Promise.reject(new ApiProblem(409, 'name-taken')))));
    fixture.componentRef.setInput('save', save);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();

    const input = document.body.querySelector<HTMLInputElement>('input[type="text"]');
    if (!input) throw new Error('name field missing');
    const submit = [...document.body.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].at(-1);
    expect(submit?.disabled).toBe(false);
    submit?.click();
    expect(save).not.toHaveBeenCalled();
    input.value = 'Konzertmappe';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    [...document.body.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].at(-1)?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(input.getAttribute('aria-invalid')).toBe('true');
    });

    const error = document.getElementById(input.getAttribute('aria-describedby') ?? '');
    expect(error?.textContent).toContain('Dieser Name ist schon vergeben.');
    expect(toasts.error).not.toHaveBeenCalled();
  });
});
