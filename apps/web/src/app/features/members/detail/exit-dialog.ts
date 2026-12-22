import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, DECEASED_REASON_KEY, exitPreviewResponseSchema, MEMBER_LIMITS, noticeDateProblem, statusHistoryResponseSchema, type ExitMemberBody, type ExitPreviewResponse } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmTextarea } from '@vm-web/ui';
import { of } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { debounced } from '../../../core/util/debounced';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { ToggleField } from '../../../shared/ui/toggle-field';

@Component({
  selector: 'vm-exit-dialog',
  imports: [TranslocoPipe, PluralPipe, DatePipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmTextarea, FormDialog, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './exit-dialog.html',
})
export class ExitDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly memberId = input.required<string>();
  readonly name = input.required<string>();
  readonly exited = output<void>();

  protected readonly deviationMax = MEMBER_LIMITS.deviationReason;
  protected readonly noticeDate = signal('');
  private readonly noticeQuery = debounced(this.noticeDate, 200);
  protected readonly exitDate = signal('');
  private readonly exitQuery = debounced(this.exitDate, 200);
  protected readonly reasonKey = signal('');
  protected readonly deviationReason = signal('');
  protected readonly lockAccount = signal(true);
  protected readonly busy = signal(false);
  private proposed = '';

  protected readonly preview = rxResource({
    params: () => (this.open() ? { memberId: this.memberId(), noticeDate: this.noticeQuery() || undefined, exitDate: this.exitQuery() || undefined } : null),
    stream: ({ params }) =>
      params ? this.api.get(apiUrl('members', 'exitPreview', { memberId: params.memberId }), exitPreviewResponseSchema, { noticeDate: params.noticeDate, exitDate: params.exitDate }) : of(null),
  });
  protected readonly info = linkedSignal<ExitPreviewResponse | null | undefined, ExitPreviewResponse | null>({
    source: () => (this.preview.isLoading() ? undefined : this.preview.hasValue() ? this.preview.value() : null),
    computation: (loaded, previous) => (loaded === undefined ? (previous?.value ?? null) : loaded),
  });
  protected readonly reason = computed(() => this.info()?.reasons.find((r) => r.key === this.reasonKey()) ?? null);
  protected readonly needsNotice = computed(() => this.reason()?.requiresNotice ?? true);
  protected readonly deceased = computed(() => this.reasonKey() === DECEASED_REASON_KEY);
  protected readonly noticeProblem = computed(() => {
    const info = this.info();
    return info && this.needsNotice() && this.noticeDate() ? noticeDateProblem(this.noticeDate(), this.exitDate(), info.today) : null;
  });
  protected readonly shortened = computed(() => {
    const info = this.info();
    return !!info && this.needsNotice() && !!this.exitDate() && this.exitDate() < info.earliestExitDate;
  });
  protected readonly valid = computed(() => {
    const info = this.info();
    return (
      !!info &&
      !this.preview.isLoading() &&
      !info.alreadyExited &&
      (!this.needsNotice() || !!this.noticeDate()) &&
      !this.noticeProblem() &&
      !!this.exitDate() &&
      this.exitDate() >= info.minExitDate &&
      !!this.reason() &&
      (!this.shortened() || !!this.deviationReason().trim())
    );
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.noticeDate.set('');
        this.exitDate.set('');
        this.proposed = '';
        this.reasonKey.set('');
        this.deviationReason.set('');
        this.lockAccount.set(true);
      });
    });
    effect(() => {
      const info = this.info();
      if (!info) return;
      untracked(() => {
        if (!this.noticeDate()) this.noticeDate.set(info.noticeDate);
        if (this.needsNotice() && info.earliestExitDate !== this.proposed) this.proposeEarliest(info.earliestExitDate);
      });
    });
  }

  protected chooseReason(key: string): void {
    this.reasonKey.set(key);
    const info = this.info();
    if (!info) return;
    if (this.needsNotice()) this.proposeEarliest(info.earliestExitDate);
    else if (this.exitDate() === this.proposed) this.exitDate.set('');
  }

  private proposeEarliest(earliest: string): void {
    if (!this.exitDate() || this.exitDate() === this.proposed) this.exitDate.set(earliest);
    this.proposed = earliest;
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const info = this.info();
    const body: ExitMemberBody = {
      noticeDate: this.needsNotice() ? this.noticeDate() : null,
      exitDate: this.exitDate(),
      reasonKey: this.reasonKey(),
      deviationReason: this.shortened() ? this.deviationReason().trim() : null,
      lockAccount: info?.account.status === 'active' && this.lockAccount(),
    };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'exit', { memberId: this.memberId() }), body, statusHistoryResponseSchema), {
        success: { key: 'members.exit.done', params: { name: this.name() } },
      });
      if (done) this.exited.emit();
      return !!done;
    });
  }
}
