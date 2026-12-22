import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken, Injector, type Type } from '@angular/core';
import type { ActivatedRouteSnapshot, CanDeactivateFn } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { APP_QUERY } from '@vm-web/shared';

import type { ConfirmService } from '../actions/action-runner';
import { focusFirstInvalid } from '../util/focus-invalid';

export interface PendingChange {
  pending(): boolean;
  settle(): Promise<boolean>;
  discard(): void;
}

const TEXTS = { title: 'common.save.leaveTitle', text: 'common.save.leaveText' };

export const LOAD_CONFIRM_SERVICE = new InjectionToken<() => Promise<Type<ConfirmService>>>('LOAD_CONFIRM_SERVICE', {
  factory: () => () => import('../actions/action-runner').then((m) => m.ConfirmService),
});

@Injectable({ providedIn: 'root' })
export class PendingChanges {
  private readonly injector = inject(Injector);
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly loadConfirmService = inject(LOAD_CONFIRM_SERVICE);
  private confirmService: Promise<Type<ConfirmService>> | undefined;
  private readonly focusInvalid = focusFirstInvalid();
  private readonly changes = new Set<PendingChange>();
  private leaving: Promise<boolean> | null = null;

  constructor() {
    this.window?.addEventListener('beforeunload', (event) => {
      if (this.open().length) event.preventDefault();
    });
  }

  register(change: PendingChange): () => void {
    this.changes.add(change);
    this.confirmServiceType().catch(() => undefined);
    return () => this.changes.delete(change);
  }

  leave(): Promise<boolean> {
    this.leaving ??= this.settleOrAsk().finally(() => (this.leaving = null));
    return this.leaving;
  }

  discard(): void {
    this.changes.forEach((change) => change.discard());
  }

  private open(): PendingChange[] {
    return [...this.changes].filter((change) => change.pending());
  }

  private async settleOrAsk(): Promise<boolean> {
    await Promise.all(this.open().map((change) => change.settle()));
    const unsaved = this.open();
    if (!unsaved.length) return true;
    const discard = await this.confirmDiscard();
    if (discard) unsaved.forEach((change) => change.discard());
    else this.focusInvalid();
    return discard;
  }

  private async confirmDiscard(): Promise<boolean> {
    const type = await this.confirmServiceType().catch(() => null);
    if (!type) return this.confirmNatively();
    return this.injector.get(type).confirm(TEXTS.title, TEXTS.text, {}, 'common.save.discard', 'common.save.stay');
  }

  private confirmNatively(): boolean {
    const transloco = this.injector.get(TranslocoService);
    return this.window?.confirm(`${transloco.translate(TEXTS.title)}\n\n${transloco.translate(TEXTS.text)}`) ?? false;
  }

  private confirmServiceType(): Promise<Type<ConfirmService>> {
    this.confirmService ??= this.loadConfirmService().catch((error: unknown) => {
      this.confirmService = undefined;
      throw error;
    });
    return this.confirmService;
  }
}

export const settleBeforeLeaving: CanDeactivateFn<unknown> = () => inject(PendingChanges).leave();

export function pathOrTabChanged(from: ActivatedRouteSnapshot, to: ActivatedRouteSnapshot): boolean {
  const pathOf = (route: ActivatedRouteSnapshot) => route.url.map((segment) => segment.path).join('/');
  return pathOf(from) !== pathOf(to) || from.queryParams[APP_QUERY.tab] !== to.queryParams[APP_QUERY.tab];
}
