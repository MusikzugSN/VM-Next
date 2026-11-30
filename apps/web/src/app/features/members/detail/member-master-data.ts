import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, memberMasterDataResponseSchema, type MemberMasterDataResponse } from '@vm-web/shared';
import { VmButton } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { focusFirstInvalid } from '../../../core/util/focus-invalid';
import { PageProblem } from '../../../shared/ui/page-problem';
import { draftOf, emptyDraft, fieldsOf, sameDraft, type MemberDraft } from '../ui/member-draft';
import { MemberFields } from '../ui/member-fields';
import { EmergencyContactsCard } from './emergency-contacts-card';
import { GuardiansCard } from './guardians-card';

@Component({
  selector: 'vm-member-master-data',
  imports: [TranslocoPipe, VmButton, PageProblem, MemberFields, GuardiansCard, EmergencyContactsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './member-master-data.html',
})
export class MemberMasterData {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly focusInvalid = focusFirstInvalid();

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);
  readonly changed = output<void>();

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'masterData', { memberId: params }), memberMasterDataResponseSchema),
  });
  protected readonly data = signal<MemberMasterDataResponse | null>(null);
  protected readonly draft = signal<MemberDraft>(emptyDraft());
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly dirty = computed(() => {
    const data = this.data();
    return !!data && !sameDraft(draftOf(data), this.draft());
  });

  constructor() {
    effect(() => {
      if (this.resource.hasValue()) {
        const value = this.resource.value();
        untracked(() => this.apply(value));
      }
    });
  }

  protected apply(data: MemberMasterDataResponse): void {
    this.data.set(data);
    this.draft.set(draftOf(data));
  }

  protected reset(): void {
    const data = this.data();
    if (data) this.draft.set(draftOf(data));
    this.errors.set({});
  }

  protected async save(): Promise<void> {
    if (!this.dirty() || this.busy()) return;
    this.errors.set({});
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('members', 'updateMasterData', { memberId: this.memberId() }), fieldsOf(this.draft()), memberMasterDataResponseSchema),
      { busy: this.busy, success: { key: 'members.detail.saved' }, onProblem: fieldProblemHandler(this.errors, () => this.focusInvalid(this.host.nativeElement)) },
    );
    if (done) {
      this.apply(done.value);
      this.changed.emit();
    }
  }
}
