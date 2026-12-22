import { Directive, effect, ElementRef, inject, input } from '@angular/core';

import type { AutoSave } from '../../core/forms/auto-save';

const IMMEDIATE_SELECTOR = 'select, input[type="checkbox"], input[type="radio"]';
const CHANGED_ATTR = 'data-changed';

@Directive({
  selector: '[vmAutoSave]',
  host: {
    '(input)': 'markChanged($event)',
    '(change)': 'settleOnChoice($event)',
    '(focusout)': 'settleOnLeave($event)',
    '(submit)': 'settleOnSubmit($event)',
  },
})
export class AutoSaveForm {
  readonly vmAutoSave = input.required<Pick<AutoSave<unknown>, 'status' | 'settle' | 'pending'>>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    effect(() => {
      const status = this.vmAutoSave().status();
      if (status === 'saved' || status === 'idle') this.clearMarks();
    });
  }

  protected markChanged(event: Event): void {
    if (this.vmAutoSave().pending()) (event.target as Element).closest('[vm-field]')?.setAttribute(CHANGED_ATTR, '');
  }

  protected settleOnChoice(event: Event): void {
    this.markChanged(event);
    if ((event.target as Element).matches(IMMEDIATE_SELECTOR)) void this.vmAutoSave().settle();
  }

  protected settleOnLeave(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && this.host.contains(event.relatedTarget)) return;
    void this.vmAutoSave().settle();
  }

  protected settleOnSubmit(event: Event): void {
    event.preventDefault();
    void this.vmAutoSave().settle();
  }

  private clearMarks(): void {
    for (const field of this.host.querySelectorAll(`[${CHANGED_ATTR}]`)) field.removeAttribute(CHANGED_ATTR);
  }
}
