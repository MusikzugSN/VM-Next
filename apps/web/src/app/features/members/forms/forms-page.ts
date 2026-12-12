import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, formsOverviewResponseSchema, issueBatchResponseSchema, normalizeFormCode, type IssueBatchBody } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, VmTable } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { PageProblem } from '../../../shared/ui/page-problem';
import { barcodeDetector, CodeScanner } from './code-scanner';
import { QuickEntryDialog } from './quick-entry-dialog';

type Target = 'open-consents' | 'ensemble';

@Component({
  selector: 'vm-forms-page',
  imports: [TranslocoPipe, DatePipe, RouterLink, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, PageProblem, QuickEntryDialog, CodeScanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forms-page.html',
})
export class FormsPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);

  readonly code = input<string>();

  protected readonly canScan = barcodeDetector() !== null;
  protected readonly overview = rxResource({ stream: () => this.api.get(apiUrl('forms', 'overview'), formsOverviewResponseSchema) });
  protected readonly typed = signal('');
  protected readonly typedValid = computed(() => normalizeFormCode(this.typed()) !== null);
  protected readonly entryCode = signal<string | null>(null);
  protected readonly entryOpen = signal(false);
  protected readonly scanning = signal(false);
  protected readonly target = signal<Target>('open-consents');
  protected readonly ensembleId = signal('');
  protected readonly busy = signal(false);
  protected readonly lastBatch = signal<{ id: string; count: number } | null>(null);
  protected readonly canIssue = computed(() => (this.target() === 'ensemble' ? !!this.ensembleId() : (this.overview.hasValue() ? this.overview.value().openConsents : 0) > 0));
  protected readonly noticeUrl = apiUrl('forms', 'privacyNotice');
  protected readonly applicationUrl = apiUrl('forms', 'blankApplication');

  constructor() {
    effect(() => {
      const code = this.code();
      if (code) untracked(() => this.openEntry(code));
    });
    effect(() => {
      const ensembles = this.overview.hasValue() ? this.overview.value().ensembles : [];
      if (!untracked(this.ensembleId) && ensembles.length) this.ensembleId.set(ensembles[0].id);
    });
  }

  protected batchUrl(id: string): string {
    return apiUrl('forms', 'batchPdf', { batchId: id });
  }

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected percent(returned: number, count: number): number {
    return count ? Math.round((returned / count) * 100) : 0;
  }

  protected openTyped(): void {
    const code = normalizeFormCode(this.typed());
    if (code) this.openEntry(code);
  }

  protected openEntry(code: string): void {
    this.entryCode.set(code);
    this.entryOpen.set(true);
    if (this.code()) void this.router.navigate([], { queryParams: { code: null }, replaceUrl: true });
  }

  protected entrySaved(event: { next: boolean }): void {
    this.typed.set('');
    this.overview.reload();
    if (event.next && this.canScan) this.scanning.set(true);
  }

  protected reissued(batchId: string): void {
    this.lastBatch.set({ id: batchId, count: 1 });
    this.overview.reload();
  }

  protected async issue(): Promise<void> {
    if (!this.canIssue() || this.busy()) return;
    const body: IssueBatchBody = this.target() === 'ensemble' ? { kind: 'ensemble', ensembleId: this.ensembleId() } : { kind: 'open-consents' };
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('forms', 'issueBatch'), body, issueBatchResponseSchema), {
      busy: this.busy,
      success: { key: 'members.forms.issued' },
    });
    if (!done) return;
    this.lastBatch.set({ id: done.value.batchId, count: done.value.count });
    this.overview.reload();
  }
}
