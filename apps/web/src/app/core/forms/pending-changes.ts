import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import type { ActivatedRouteSnapshot, CanDeactivateFn } from '@angular/router';
import { APP_QUERY } from '@vm-web/shared';

import { ConfirmService } from '../actions/action-runner';
import { focusFirstInvalid } from '../util/focus-invalid';

export interface PendingChange {
  pending(): boolean;
  settle(): Promise<boolean>;
  discard(): void;
}

@Injectable({ providedIn: 'root' })
export class PendingChanges {
  private readonly confirm = inject(ConfirmService);
  private readonly focusInvalid = focusFirstInvalid();
  private readonly changes = new Set<PendingChange>();
  private leaving: Promise<boolean> | null = null;

  constructor() {
    inject(DOCUMENT).defaultView?.addEventListener('beforeunload', (event) => {
      if (this.open().length) event.preventDefault();
    });
  }

  register(change: PendingChange): () => void {
    this.changes.add(change);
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
    const discard = await this.confirm.confirm('common.save.leaveTitle', 'common.save.leaveText', {}, 'common.save.discard', 'common.save.stay');
    if (discard) unsaved.forEach((change) => change.discard());
    else this.focusInvalid();
    return discard;
  }
}

export const settleBeforeLeaving: CanDeactivateFn<unknown> = () => inject(PendingChanges).leave();

export function pathOrTabChanged(from: ActivatedRouteSnapshot, to: ActivatedRouteSnapshot): boolean {
  const pathOf = (route: ActivatedRouteSnapshot) => route.url.map((segment) => segment.path).join('/');
  return pathOf(from) !== pathOf(to) || from.queryParams[APP_QUERY.tab] !== to.queryParams[APP_QUERY.tab];
}
