import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CONSENT_LIMITS, issueBatchResponseSchema, memberConsentsResponseSchema, type MemberConsent, type MemberConsentsResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { NgIcon } from '@ng-icons/core';

export const RECORD_FORMS = ['paper', 'online'] as const;
type RecordForm = (typeof RECORD_FORMS)[number];
type Decision = 'granted' | 'revoked';

export function consentTone(state: MemberConsent['state']): 'success' | 'error' | 'neutral' {
  return state === 'granted' ? 'success' : state === 'revoked' ? 'error' : 'neutral';
}

@Component({
  selector: 'vm-consents-card',
  imports: [NgIcon, TranslocoPipe, DatePipe, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './consents-card.html',
})
export class ConsentsCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly forms = RECORD_FORMS;
  protected readonly maxGuardian = CONSENT_LIMITS.grantedBy;
  protected readonly tone = consentTone;
  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'consents', { memberId: params }), memberConsentsResponseSchema),
  });
  private readonly saved = signal<MemberConsentsResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly typeId = signal('');
  protected readonly decision = signal<Decision>('granted');
  protected readonly form = signal<RecordForm>('paper');
  protected readonly decidedOn = signal('');
  protected readonly grantedBy = signal('');
  protected readonly printing = signal(false);
  protected readonly printedBatch = signal<string | null>(null);
  protected readonly needsGuardian = computed(() => this.data()?.needsGuardian ?? false);
  protected readonly valid = computed(() => !!this.typeId() && !!this.decidedOn() && (!this.needsGuardian() || !!this.grantedBy().trim()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const data = this.data();
        if (!this.typeId()) this.typeId.set(data?.items[0]?.type.id ?? '');
        this.form.set('paper');
        this.decidedOn.set(data?.today ?? '');
        this.grantedBy.set(data?.guardians[0] ?? '');
      });
    });
  }

  protected batchUrl(batchId: string): string {
    return apiUrl('forms', 'batchPdf', { batchId });
  }

  protected async printForm(): Promise<void> {
    if (this.printing()) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('forms', 'issueBatch'), { kind: 'members', memberIds: [this.memberId()] }, issueBatchResponseSchema), {
      busy: this.printing,
      success: { key: 'members.consents.formIssued' },
    });
    if (done) this.printedBatch.set(done.value.batchId);
  }

  protected record(item: MemberConsent | null): void {
    this.typeId.set(item?.type.id ?? '');
    this.decision.set(item?.state === 'granted' ? 'revoked' : 'granted');
    this.open.set(true);
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { consentTypeId: this.typeId(), decision: this.decision(), form: this.form(), decidedOn: this.decidedOn(), grantedBy: this.grantedBy().trim() || null };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'recordConsent', { memberId: this.memberId() }), body, memberConsentsResponseSchema), {
        success: { key: 'members.consents.saved' },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }
}
