import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import global from '../../../../public/translate/de-DE/global.json';
import { fieldProblem, FormProblems } from './form-problems';

const input = (html: string) => {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  return wrapper.firstElementChild as HTMLInputElement;
};

describe('fieldProblem (N-13)', () => {
  it('reports empty required fields', () => {
    expect(fieldProblem(input('<input required>'))).toEqual({ key: 'validation.required' });
    expect(fieldProblem(input('<input aria-required="true" value=" ">'))).toEqual({ key: 'validation.required' });
    expect(fieldProblem(input('<input>'))).toBeNull();
  });

  it('reports radio groups without a choice', () => {
    const group = document.createElement('div');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-required', 'true');
    group.innerHTML = '<input type="radio" name="a"><input type="radio" name="a">';
    expect(fieldProblem(group)).toEqual({ key: 'validation.required' });
    (group.querySelector('input') as HTMLInputElement).checked = true;
    expect(fieldProblem(group)).toBeNull();
  });

  it('reports dates outside min and max with the bound as date', () => {
    expect(fieldProblem(input('<input type="date" min="2026-03-01" value="2026-02-01">'))).toEqual({ key: 'validation.date_min', params: { min: '01.03.2026' } });
    expect(fieldProblem(input('<input type="date" max="2026-03-01" value="2026-04-01">'))).toEqual({ key: 'validation.date_max', params: { max: '01.03.2026' } });
  });

  it('reports numbers out of range, wrong e-mail addresses and patterns', () => {
    expect(fieldProblem(input('<input type="number" min="1" value="0">'))).toEqual({ key: 'validation.number_min', params: { min: '1' } });
    expect(fieldProblem(input('<input type="email" value="nobody">'))).toEqual({ key: 'validation.email' });
    expect(fieldProblem(input('<input pattern="[a-z]+" value="ABC">'))).toEqual({ key: 'validation.format' });
    expect(fieldProblem(input('<input pattern="[a-z]+" value="abc">'))).toBeNull();
  });

  it('reports unreadable input as such, also in required fields', () => {
    const unreadable = (html: string) => {
      const field = input(html);
      Object.defineProperty(field, 'validity', { value: { ...field.validity, badInput: true, valid: false } });
      return field;
    };
    expect(fieldProblem(unreadable('<input type="number" required>'))).toEqual({ key: 'validation.not_a_number' });
    expect(fieldProblem(unreadable('<input type="number">'))).toEqual({ key: 'validation.not_a_number' });
    expect(fieldProblem(unreadable('<input type="date" required>'))).toEqual({ key: 'validation.format' });
  });
});

@Component({
  selector: 'vm-form-problems-host',
  imports: [FormProblems],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './form-problems.spec.html',
})
class Host {
  readonly valid = signal(false);
}

describe('FormProblems (N-13, N-16)', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    TestBed.configureTestingModule({
      imports: [TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
    });
  });

  afterEach(() => vi.restoreAllMocks());

  const setup = async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const form = element.querySelector('form') as HTMLFormElement;
    const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }));
    return { fixture, element, form, submit, name: element.querySelector('#name') as HTMLInputElement };
  };

  it('marks empty required fields at the field and focuses the first one', async () => {
    const { fixture, name, submit } = await setup();
    submit();
    const errorId = name.getAttribute('aria-describedby')?.split(' ')[0] ?? '';
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(errorId)?.textContent).toBe('Dieses Feld ist ein Pflichtfeld.');
    expect(document.getElementById(errorId)?.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    expect(name.getAttribute('aria-describedby')).toContain('name-hint');
    expect(document.activeElement).toBe(name);
    fixture.nativeElement.remove();
  });

  it('removes the mark once the field is filled', async () => {
    const { fixture, name, submit } = await setup();
    submit();
    const errorId = name.getAttribute('aria-describedby')?.split(' ')[0] ?? '';
    name.value = 'Lena';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve));
    expect(name.hasAttribute('aria-invalid')).toBe(false);
    expect(name.getAttribute('aria-describedby')).toBe('name-hint');
    expect(document.getElementById(errorId)).toBeNull();
    fixture.nativeElement.remove();
  });

  it('shows the form message when no field explains the problem', async () => {
    const { fixture, element, name, submit } = await setup();
    name.value = 'Lena';
    submit();
    const alert = element.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe('Ein Teil der Angaben fehlt oder passt nicht zusammen. Prüfe die Angaben im Formular.');
    expect(document.activeElement).toBe(alert);
    fixture.componentInstance.valid.set(true);
    await fixture.whenStable();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    fixture.nativeElement.remove();
  });

  it('does nothing when the form is valid', async () => {
    const { fixture, name, submit } = await setup();
    fixture.componentInstance.valid.set(true);
    await fixture.whenStable();
    submit();
    expect(name.hasAttribute('aria-invalid')).toBe(false);
    fixture.nativeElement.remove();
  });

  it('ignores the submit of a form nested in the marked area', async () => {
    const { fixture, element } = await setup();
    element.querySelector('#inner')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(element.querySelector('#outer [role="alert"]')).toBeNull();
    fixture.nativeElement.remove();
  });
});
