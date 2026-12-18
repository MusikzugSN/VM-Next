import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom, type Observable } from 'rxjs';
import { VmConfirmDialogService, VmToastService } from '@vm-web/ui';


import { isApiProblem } from '../api/api-problem';

const UNDO_DURATION_MS = 10_000;
const TOASTER_SELECTOR = 'vm-toaster, z-sonner';
const FORM_SELECTOR = 'form, [role="dialog"]';
const PERSISTENT_ERROR = { duration: Number.POSITIVE_INFINITY, important: true };

export type FieldProblemHandler = (problem: unknown) => boolean;

export interface RunOptions {
  /** Toast after success (i18n key + params). */
  success?: { key: string; params?: Record<string, unknown>; undo?: () => void };
  /** Called with the problem instead of the toast, e.g. to show field errors in a form. */
  onProblem?: (problem: unknown) => boolean | void;
  /** Flag that is `true` while the action runs, e.g. to disable the save button. */
  busy?: { set(value: boolean): void };
  /** i18n key of the toast for failures that are not API problems (default `errors.unknown`). */
  fallbackKey?: string;
}

/**
 * Runs user actions against the API: shows a success toast if wanted and turns failures into a
 * toast with the text of the problem code (`errors.<code>`). Returns `undefined` on failure.
 */
@Injectable({ providedIn: 'root' })
export class ActionRunner {
  private readonly sonner = inject(VmToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly fieldProblemHandlers: FieldProblemHandler[] = [];

  withFieldProblems<T>(handler: FieldProblemHandler, start: () => Promise<T>): Promise<T> {
    this.fieldProblemHandlers.push(handler);
    try {
      return start();
    } finally {
      this.fieldProblemHandlers.pop();
    }
  }

  /** Success toast for results that are only known after the action (e.g. counts). */
  notify(key: string, params: Record<string, unknown> = {}, undo?: () => void): void {
    const text = this.transloco.translate(key, params);
    if (undo) this.sonner.success(text, { duration: UNDO_DURATION_MS, action: { label: this.transloco.translate('common.actions.undo'), onClick: undo } });
    else this.sonner.success(text);
  }

  async run<T>(action: () => Promise<T>, options: RunOptions = {}): Promise<{ value: T } | undefined> {
    const fromForm = this.startedInForm();
    const fieldProblems = this.fieldProblemHandlers.at(-1);
    options.busy?.set(true);
    let failure: unknown;
    try {
      const value = await action();
      if (options.success) this.notify(options.success.key, options.success.params, options.success.undo);
      return { value };
    } catch (error) {
      if (options.onProblem?.(error) === true) return undefined;
      if (fieldProblems?.(error) === true) return undefined;
      failure = error;
    } finally {
      options.busy?.set(false);
    }
    const text = this.transloco.translate(isApiProblem(failure) ? failure.messageKey : (options.fallbackKey ?? 'errors.unknown'));
    if (fromForm) {
      this.sonner.error(text, PERSISTENT_ERROR);
      return undefined;
    }
    return this.offerRetry(text, () => this.run(action, options));
  }

  private startedInForm(): boolean {
    return !!this.document.activeElement?.closest(FORM_SELECTOR);
  }

  private offerRetry<T>(text: string, retry: () => Promise<T | undefined>): Promise<T | undefined> {
    if (!this.document.querySelector(TOASTER_SELECTOR)) {
      this.sonner.error(text, PERSISTENT_ERROR);
      return Promise.resolve(undefined);
    }
    return new Promise((resolve) => {
      this.sonner.error(text, {
        ...PERSISTENT_ERROR,
        action: { label: this.transloco.translate('common.actions.retry'), onClick: () => resolve(retry()) },
        onDismiss: () => resolve(undefined),
      });
    });
  }

  /** `run` for a single API request; the request is only built inside the error handling. */
  runOnce<T>(request: () => Observable<T>, options: RunOptions = {}): Promise<{ value: T } | undefined> {
    return this.run(() => firstValueFrom(request()), options);
  }
}

/** Confirmation for actions that cannot be undone (Design Guideline: only those get a dialog). */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly alerts = inject(VmConfirmDialogService);
  private readonly actions = inject(ActionRunner);
  private readonly transloco = inject(TranslocoService);

  /** Resolves `true` when the person confirms. */
  confirmDelete(titleKey: string, textKey: string, params: Record<string, unknown> = {}): Promise<boolean> {
    return this.confirm(titleKey, textKey, params, 'common.actions.delete');
  }

  /** Asks first, then runs the deletion; `undefined` when cancelled or failed. */
  async confirmedDelete<T>(
    titleKey: string,
    textKey: string,
    params: Record<string, unknown>,
    request: () => Observable<T>,
    options: RunOptions = {},
  ): Promise<{ value: T } | undefined> {
    if (!(await this.confirmDelete(titleKey, textKey, params))) return undefined;
    return this.actions.runOnce(request, options);
  }

  /** Like `confirmDelete`, with an own button text (e.g. „Zurücksetzen“, „Übernehmen“). */
  confirm(titleKey: string, textKey: string, params: Record<string, unknown>, okKey: string): Promise<boolean> {
    return new Promise((resolve) => {
      // Escape and a click on the mask go through the cancel path of the overlay as well.
      this.alerts.confirm({
        zTitle: this.transloco.translate(titleKey, params),
        zDescription: this.transloco.translate(textKey, params),
        zOkText: this.transloco.translate(okKey),
        zCancelText: this.transloco.translate('common.actions.cancel'),
        zOkDestructive: true,
        zOnOk: () => resolve(true),
        zOnCancel: () => resolve(false),
      });
    });
  }
}
