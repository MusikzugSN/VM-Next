import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';

import { focusElement, focusFirstIn } from './focus';

const ROW_SELECTOR = ':is(ul, ol, tbody) > :is(li, tr)';
const SUBMIT_WINDOW_MS = 15_000;

interface RowMemory {
  row: HTMLElement;
  list: HTMLElement;
  index: number;
}

interface SubmitMemory {
  scope: HTMLElement;
  at: number;
}

interface SubmitterMemory {
  submitter: HTMLElement;
  wasDisabled: boolean;
  at: number;
}

@Injectable({ providedIn: 'root' })
export class FocusGuide {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private row: RowMemory | null = null;
  private submit: SubmitMemory | null = null;
  private submitter: SubmitterMemory | null = null;

  start(): void {
    const doc = this.document;
    const onFocusIn = (event: FocusEvent) => this.rememberRow(event.target);
    const onSubmit = (event: SubmitEvent) => this.rememberSubmit(event.target, event.submitter);
    doc.addEventListener('focusin', onFocusIn, true);
    doc.addEventListener('submit', onSubmit, true);
    const observer = new MutationObserver(() => {
      this.rescueRow();
      this.followProblem();
      this.returnToSubmitter();
    });
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-invalid', 'disabled'] });
    this.destroyRef.onDestroy(() => {
      doc.removeEventListener('focusin', onFocusIn, true);
      doc.removeEventListener('submit', onSubmit, true);
      observer.disconnect();
    });
  }

  private rememberRow(target: EventTarget | null): void {
    if (!(target instanceof HTMLElement) || !target.closest('main')) return;
    const row = target.closest<HTMLElement>(ROW_SELECTOR);
    const list = row?.parentElement;
    this.row = row && list ? { row, list, index: [...list.children].indexOf(row) } : null;
  }

  private rescueRow(): void {
    const memory = this.row;
    if (!memory || memory.row.isConnected || !this.focusLost()) return;
    this.row = null;
    if (!memory.list.isConnected) return;
    const rows = [...memory.list.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
    const next = rows[memory.index] ?? rows[memory.index - 1];
    if (next) return focusFirstIn(next);
    const heading = this.headingBefore(memory.list);
    if (heading) focusElement(heading);
  }

  private headingBefore(element: HTMLElement): HTMLElement | null {
    const headings = [...this.document.querySelectorAll<HTMLElement>('main :is(h1, h2, h3)')];
    return headings.filter((h) => h.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).pop() ?? null;
  }

  private rememberSubmit(target: EventTarget | null, submitter: HTMLElement | null): void {
    if (!(target instanceof HTMLFormElement)) return;
    const at = Date.now();
    this.submit = { scope: target.closest<HTMLElement>('[role="dialog"]') ?? target, at };
    const hadFocus = submitter !== null && (this.document.activeElement === submitter || this.focusLost());
    this.submitter = hadFocus ? { submitter, wasDisabled: false, at } : null;
  }

  private returnToSubmitter(): void {
    const memory = this.submitter;
    if (!memory) return;
    if (!memory.submitter.isConnected || Date.now() - memory.at > SUBMIT_WINDOW_MS) {
      this.submitter = null;
      return;
    }
    if (memory.submitter.matches(':disabled')) {
      memory.wasDisabled = true;
      return;
    }
    if (!memory.wasDisabled) return;
    this.submitter = null;
    if (this.focusLost()) memory.submitter.focus();
  }

  private followProblem(): void {
    const memory = this.submit;
    if (!memory) return;
    if (!memory.scope.isConnected || Date.now() - memory.at > SUBMIT_WINDOW_MS) {
      this.submit = null;
      return;
    }
    const active = this.document.activeElement;
    if (active?.closest('[aria-invalid="true"]')) return;
    const invalid = memory.scope.querySelector<HTMLElement>('[aria-invalid="true"]');
    const alert = invalid ? null : memory.scope.querySelector<HTMLElement>('[role="alert"]');
    const target = invalid ?? alert;
    if (!target) return;
    this.submit = null;
    if (invalid) focusFirstIn(invalid);
    else focusElement(target);
  }

  private focusLost(): boolean {
    const active = this.document.activeElement;
    return !active || active === this.document.body;
  }
}
