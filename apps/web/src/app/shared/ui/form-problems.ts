import { DestroyRef, Directive, effect, ElementRef, inject, input } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';

import { focusElement, focusFirstIn, isVisible } from '../../core/a11y/focus';

const FIELD_SELECTOR = 'input, select, textarea, [role="radiogroup"]';
const REQUIRED_SELECTOR = '[required], [aria-required="true"]';
const MARK_ATTR = 'data-problem';
const ERROR_CLASSES = 'inline-flex items-start gap-spacing-xs text-body-small text-error';
const ALERT_CLASSES = 'rounded-small bg-destructive-soft p-3 text-destructive-ink';

let nextId = 0;

export interface FieldProblem {
  key: string;
  params?: Record<string, unknown>;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isControl(field: Element): field is Control {
  return field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement;
}

export function isMissing(field: Element): boolean {
  if (field.matches('[role="radiogroup"]')) return !field.querySelector('input:checked, [aria-checked="true"]');
  if (field instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio')) return !field.checked;
  if (isControl(field)) return !field.value.trim();
  return false;
}

function formatBound(field: HTMLInputElement, value: string): string {
  if (field.type !== 'date') return value;
  const [year, month, day] = value.split('-');
  return `${day}.${month}.${year}`;
}

function boundProblem(field: HTMLInputElement, kind: 'min' | 'max'): FieldProblem {
  const prefix = field.type === 'date' ? 'date' : 'number';
  return { key: `validation.${prefix}_${kind}`, params: { [kind]: formatBound(field, field[kind]) } };
}

export function fieldProblem(field: Element): FieldProblem | null {
  if (field.matches(REQUIRED_SELECTOR) && isMissing(field)) return { key: 'validation.required' };
  if (!(field instanceof HTMLInputElement) || !field.value) return null;
  const { validity } = field;
  if (validity.badInput) return { key: 'validation.not_a_number' };
  if (validity.rangeUnderflow) return boundProblem(field, 'min');
  if (validity.rangeOverflow) return boundProblem(field, 'max');
  if (validity.typeMismatch && field.type === 'email') return { key: 'validation.email' };
  if (validity.typeMismatch || validity.patternMismatch || validity.stepMismatch) return { key: 'validation.format' };
  return null;
}

export function fieldsWithProblems(scope: Element): HTMLElement[] {
  return [...scope.querySelectorAll<HTMLElement>(FIELD_SELECTOR)].filter(
    (field) => !field.matches(':disabled') && field.getAttribute('aria-invalid') !== 'true' && isVisible(field) && fieldProblem(field) !== null,
  );
}

@Directive({
  selector: '[vmFormProblems]',
  exportAs: 'vmFormProblems',
  host: { '(submit)': 'onSubmit()', '(input)': 'scheduleRefresh()', '(change)': 'scheduleRefresh()' },
})
export class FormProblems {
  readonly vmFormProblems = input(true);
  readonly vmFormProblemsKey = input('common.formIncomplete');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly transloco = inject(TranslocoService);
  private alert: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.vmFormProblems()) this.removeAlert();
    });
    inject(DestroyRef).onDestroy(() => this.removeAlert());
  }

  protected onSubmit(): void {
    if (!this.vmFormProblems()) this.reveal();
  }

  reveal(): void {
    this.removeAlert();
    this.refresh();
    for (const field of fieldsWithProblems(this.host)) this.mark(field);
    const invalid = this.host.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalid) return focusFirstIn(invalid);
    const shown = [...this.host.querySelectorAll<HTMLElement>('[role="alert"]')].find(isVisible);
    if (shown) return focusElement(shown);
    this.alert = this.createAlert();
    focusElement(this.alert);
  }

  clear(): void {
    this.removeAlert();
    for (const field of this.marked()) this.unmark(field);
  }

  protected scheduleRefresh(): void {
    setTimeout(() => this.refresh());
  }

  private refresh(): void {
    for (const field of this.marked()) {
      const problem = fieldProblem(field);
      const error = this.host.ownerDocument.getElementById(field.getAttribute(MARK_ATTR) ?? '');
      if (!problem) this.unmark(field);
      else if (error) error.textContent = this.text(problem);
    }
  }

  private marked(): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>(`[${MARK_ATTR}]`)];
  }

  private text(problem: FieldProblem): string {
    return this.transloco.translate(problem.key, problem.params ?? {});
  }

  private mark(field: HTMLElement): void {
    const problem = fieldProblem(field);
    if (!problem || field.hasAttribute(MARK_ATTR)) return;
    const error = this.host.ownerDocument.createElement('span');
    error.id = `vm-field-problem-${++nextId}`;
    error.className = ERROR_CLASSES;
    error.textContent = this.text(problem);
    const container = field.closest('label[vm-field]');
    if (container) container.appendChild(error);
    else field.after(error);
    field.setAttribute(MARK_ATTR, error.id);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [error.id, field.getAttribute('aria-describedby')].filter(Boolean).join(' '));
  }

  private unmark(field: HTMLElement): void {
    const id = field.getAttribute(MARK_ATTR) ?? '';
    this.host.ownerDocument.getElementById(id)?.remove();
    field.removeAttribute(MARK_ATTR);
    field.removeAttribute('aria-invalid');
    const rest = (field.getAttribute('aria-describedby') ?? '').split(' ').filter((part) => part && part !== id);
    if (rest.length) field.setAttribute('aria-describedby', rest.join(' '));
    else field.removeAttribute('aria-describedby');
  }

  private createAlert(): HTMLElement {
    const alert = this.host.ownerDocument.createElement('p');
    alert.setAttribute('role', 'alert');
    alert.className = ALERT_CLASSES;
    alert.textContent = this.transloco.translate(this.vmFormProblemsKey());
    this.host.prepend(alert);
    return alert;
  }

  private removeAlert(): void {
    this.alert?.remove();
    this.alert = null;
  }
}
