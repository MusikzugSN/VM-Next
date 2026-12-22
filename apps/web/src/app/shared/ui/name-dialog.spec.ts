import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import global from '../../../../public/translate/de-DE/global.json';
import { ApiProblem } from '../../core/api/api-problem';
import { NameDialog, nameProblemCode } from './name-dialog';

describe('nameProblemCode', () => {
  it('turns a taken name into the field error of the name', () => {
    expect(nameProblemCode(new ApiProblem(409, 'name-taken'))).toBe('name_taken');
  });

  it('takes the validation code of the name field', () => {
    expect(nameProblemCode(new ApiProblem(400, 'validation-failed', [{ path: '/body/name', code: 'too_big' }]))).toBe('too_big');
  });

  it('leaves other problems to the snackbar', () => {
    expect(nameProblemCode(new ApiProblem(400, 'validation-failed', [{ path: '/body/other', code: 'too_big' }]))).toBeNull();
    expect(nameProblemCode(new ApiProblem(500, 'internal-error'))).toBeNull();
    expect(nameProblemCode(new Error('x'))).toBeNull();
  });
});

describe('NameDialog', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function render(initial: string) {
    const save = vi.fn(async () => true);
    await TestBed.configureTestingModule({
      imports: [NameDialog, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    }).compileComponents();
    const fixture = TestBed.createComponent(NameDialog);
    fixture.componentRef.setInput('titleKey', 'common.actions.create');
    fixture.componentRef.setInput('labelKey', 'common.actions.create');
    fixture.componentRef.setInput('initial', initial);
    fixture.componentRef.setInput('save', save);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const submit = [...document.body.querySelectorAll<HTMLButtonElement>('button[type="submit"]')].at(-1);
    return { fixture, save, submit };
  }

  it('lets the person submit an empty name when creating and shows the error at the field', async () => {
    const { fixture, save, submit } = await render('');
    expect(submit?.getAttribute('aria-disabled')).not.toBe('true');
    expect(submit?.disabled).toBe(false);
    submit?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(save).not.toHaveBeenCalled();
    const input = document.body.querySelector('input[vm-input]');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    expect(document.body.textContent).toContain('Dieses Feld ist ein Pflichtfeld.');
    expect(document.body.querySelector('[vm-field-label]')?.textContent).toContain('*');
  });

  it('keeps „Speichern“ locked while a rename changes nothing', async () => {
    const { submit } = await render('Marsch');
    expect(submit?.getAttribute('aria-disabled') === 'true' || submit?.disabled).toBe(true);
  });
});
