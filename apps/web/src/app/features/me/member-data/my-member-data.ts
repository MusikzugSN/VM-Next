import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  apiUrl,
  CHANGE_FIELDS,
  CHANGE_LIMITS,
  changeRequestListSchema,
  myConsentsResponseSchema,
  myMemberDataResponseSchema,
  type ChangeField,
  type ChangeRequest,
  type MyConsentsResponse,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSwitch, VmTextarea } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { isApiProblem } from '../../../core/api/api-problem';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { DownloadMenu } from '../../../shared/ui/download-menu';
import { NgIcon } from '@ng-icons/core';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { MyIban } from './my-iban';

type Consent = MyConsentsResponse['items'][number];
type Draft = Record<ChangeField, string>;

@Component({
  selector: 'vm-my-member-data',
  imports: [NgIcon, DownloadMenu, TranslocoPipe, DatePipe, DecimalPipe, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSwitch, VmTextarea, FormDialog, SectionProblem, MyIban],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './my-member-data.html',
})
export class MyMemberData {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  protected readonly canClaim = inject(AccountingCountStore).canClaim;
  protected readonly fields = CHANGE_FIELDS;
  protected readonly maxMessage = CHANGE_LIMITS.message;
  protected readonly data = rxResource({ stream: () => this.api.get(apiUrl('me', 'memberData'), myMemberDataResponseSchema) });
  protected readonly notLinked = computed(() => {
    const error = this.data.error();
    return isApiProblem(error) && error.code === 'no-member-linked';
  });
  protected readonly consents = rxResource({
    params: () => (this.data.hasValue() ? true : undefined),
    stream: () => this.api.get(apiUrl('me', 'memberConsents'), myConsentsResponseSchema),
  });
  private readonly decided = signal<MyConsentsResponse | null>(null);
  protected readonly consentData = computed(() => this.decided() ?? (this.consents.hasValue() ? this.consents.value() : null));
  protected readonly requests = rxResource({
    params: () => (this.data.hasValue() ? true : undefined),
    stream: () => this.api.get(apiUrl('me', 'changeRequests'), changeRequestListSchema),
  });

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly deciding = signal<string | null>(null);
  protected readonly draft = signal<Draft>({ lastName: '', email: '', phone: '', mobile: '', street: '', postalCode: '', city: '' });
  protected readonly validFrom = signal('');
  protected readonly message = signal('');
  protected readonly changes = computed(() => {
    if (!this.data.hasValue()) return {};
    const member = this.data.value().member;
    const draft = this.draft();
    const out: Partial<Record<ChangeField, string | null>> = {};
    for (const field of CHANGE_FIELDS) {
      const value = draft[field].trim() || null;
      if (value !== (member[field] ?? null)) out[field] = value;
    }
    return out;
  });
  protected readonly hasChanges = computed(() => Object.keys(this.changes()).length > 0);
  protected readonly valid = computed(() => !!this.validFrom() && (this.changes().lastName === undefined || !!this.changes().lastName));
  protected readonly autocomplete: Record<ChangeField, string> = {
    lastName: 'family-name',
    email: 'email',
    phone: 'tel',
    mobile: 'tel',
    street: 'street-address',
    postalCode: 'postal-code',
    city: 'address-level2',
  };

  protected exportUrl(format: 'pdf' | 'json'): string {
    return `${apiUrl('me', 'dataExport')}?format=${format}`;
  }

  protected startChange(): void {
    if (!this.data.hasValue()) return;
    const { member, today } = this.data.value();
    this.draft.set({ lastName: member.lastName, email: member.email ?? '', phone: member.phone ?? '', mobile: member.mobile ?? '', street: member.street ?? '', postalCode: member.postalCode ?? '', city: member.city ?? '' });
    this.validFrom.set(today);
    this.message.set('');
    this.open.set(true);
  }

  protected setDraft(field: ChangeField, value: string): void {
    this.draft.update((d) => ({ ...d, [field]: value }));
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const body = { changes: this.changes(), validFrom: this.validFrom(), message: this.message().trim() || null };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('me', 'createChangeRequest'), body, changeRequestListSchema), {
        success: { key: 'me.memberData.changes.sent' },
      });
      if (done) this.requests.reload();
      return !!done;
    });
  }

  protected async withdraw(request: ChangeRequest): Promise<void> {
    if (!(await this.confirm.confirm('me.memberData.changes.withdrawTitle', 'me.memberData.changes.withdrawText', {}, 'common.actions.withdraw'))) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('me', 'withdrawChangeRequest', { requestId: request.id }), {}, changeRequestListSchema), {
      success: { key: 'me.memberData.changes.withdrawn' },
    });
    if (done) this.requests.reload();
  }

  protected async decide(consent: Consent, granted: boolean): Promise<void> {
    this.deciding.set(consent.type.id);
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('me', 'decideConsent'), { consentTypeId: consent.type.id, decision: granted ? 'granted' : 'revoked' }, myConsentsResponseSchema),
      { success: { key: granted ? 'me.memberData.consents.granted' : 'me.memberData.consents.revoked', params: { name: consent.type.name } } },
    );
    this.deciding.set(null);
    if (done) this.decided.set(done.value);
  }
}
