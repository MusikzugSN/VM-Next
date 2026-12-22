import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { distinctUntilChanged, filter, firstValueFrom, map, skip, startWith, type Observable } from 'rxjs';
import { VmConfirmDialogService, VmToastService } from '@vm-web/ui';

import { isApiProblem } from '../api/api-problem';

const UNDO_DURATION_MS = 10_000;
const TOASTER_SELECTOR = 'vm-toaster, z-sonner';
const FORM_SELECTOR = 'form, [role="dialog"]';
const PERSISTENT_ERROR = { duration: Number.POSITIVE_INFINITY, important: true };

const pathOf = (url: string): string => url.split(/[?#]/)[0];

interface PersistentError {
  retryable: boolean;
  close: () => void;
}

export type FieldProblemHandler = (problem: unknown) => boolean;

export interface RunOptions {
  success?: { key: string; params?: Record<string, unknown>; undo?: () => void };
  onProblem?: (problem: unknown) => boolean | void;
  busy?: { set(value: boolean): void };
  fallbackKey?: string;
}
@Injectable({ providedIn: 'root' })
export class ActionRunner {
  private readonly sonner = inject(VmToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly document = inject(DOCUMENT);
  private readonly fieldProblemHandlers: FieldProblemHandler[] = [];
  private readonly persistentErrors = new Map<string | number, PersistentError>();

  constructor() {
    const router = inject(Router);
    router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map((event) => pathOf(event.urlAfterRedirects)),
        startWith(pathOf(router.url ?? '')),
        distinctUntilChanged(),
        skip(1),
      )
      .subscribe(() => this.dismissPersistentErrors());
  }

  dismissPersistentErrors(): void {
    this.dismissErrors(() => true);
  }

  private dismissErrors(matches: (error: PersistentError) => boolean): void {
    for (const [id, error] of [...this.persistentErrors]) {
      if (!matches(error)) continue;
      this.persistentErrors.delete(id);
      this.sonner.dismiss(id);
      error.close();
    }
  }

  withFieldProblems<T>(handler: FieldProblemHandler, start: () => Promise<T>): Promise<T> {
    this.fieldProblemHandlers.push(handler);
    try {
      return start();
    } finally {
      this.fieldProblemHandlers.pop();
    }
  }
  notify(key: string, params: Record<string, unknown> = {}, undo?: () => void): () => void {
    const text = this.transloco.translate(key, params);
    const id = undo
      ? this.sonner.success(text, { duration: UNDO_DURATION_MS, action: { label: this.transloco.translate('common.actions.undo'), onClick: undo } })
      : this.sonner.success(text);
    return () => this.sonner.dismiss(id);
  }

  async run<T>(action: () => Promise<T>, options: RunOptions = {}): Promise<{ value: T } | undefined> {
    const fromForm = this.startedInForm();
    const fieldProblems = this.fieldProblemHandlers.at(-1);
    options.busy?.set(true);
    let failure: unknown;
    try {
      const value = await action();
      this.dismissErrors((error) => !error.retryable);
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
      this.showPersistentError(text);
      return undefined;
    }
    return this.offerRetry(text, () => this.run(action, options));
  }

  private startedInForm(): boolean {
    return !!this.document.activeElement?.closest(FORM_SELECTOR);
  }

  private offerRetry<T>(text: string, retry: () => Promise<T | undefined>): Promise<T | undefined> {
    if (!this.document.querySelector(TOASTER_SELECTOR)) {
      this.showPersistentError(text);
      return Promise.resolve(undefined);
    }
    return new Promise((resolve) => {
      this.showPersistentError(text, () => resolve(retry()), () => resolve(undefined));
    });
  }

  private showPersistentError(text: string, retry?: () => void, close: () => void = () => undefined): void {
    const action = retry && {
      label: this.transloco.translate('common.actions.retry'),
      onClick: () => {
        this.persistentErrors.delete(id);
        retry();
      },
    };
    const id = this.sonner.error(text, {
      ...PERSISTENT_ERROR,
      ...(action ? { action } : {}),
      onDismiss: () => {
        if (this.persistentErrors.delete(id)) close();
      },
    });
    this.persistentErrors.set(id, { retryable: !!retry, close });
  }
  runOnce<T>(request: () => Observable<T>, options: RunOptions = {}): Promise<{ value: T } | undefined> {
    return this.run(() => firstValueFrom(request()), options);
  }
}
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly alerts = inject(VmConfirmDialogService);
  private readonly actions = inject(ActionRunner);
  private readonly transloco = inject(TranslocoService);
  confirmDelete(titleKey: string, textKey: string, params: Record<string, unknown> = {}): Promise<boolean> {
    return this.confirm(titleKey, textKey, params, 'common.actions.delete');
  }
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
  confirm(titleKey: string, textKey: string, params: Record<string, unknown>, okKey: string, cancelKey = 'common.actions.cancel'): Promise<boolean> {
    this.actions.dismissPersistentErrors();
    return new Promise((resolve) => {
      const dialog = this.alerts.confirm({
        zTitle: this.transloco.translate(titleKey, params),
        zDescription: this.transloco.translate(textKey, params),
        zOkText: this.transloco.translate(okKey),
        zCancelText: this.transloco.translate(cancelKey),
        zOkDestructive: true,
        zOnOk: () => resolve(true),
      });
      void dialog.closed.then(() => resolve(false));
    });
  }
}
