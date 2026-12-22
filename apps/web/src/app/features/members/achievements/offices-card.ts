import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, memberOfficesResponseSchema, OFFICE_NAME_MAX, type MemberOfficesResponse } from '@vm-web/shared';
import type { Observable } from 'rxjs';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { NgIcon } from '@ng-icons/core';

type Office = MemberOfficesResponse['items'][number];

@Component({
  selector: 'vm-offices-card',
  imports: [NgIcon, TranslocoPipe, DatePipe, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput, FormDialog, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './offices-card.html',
})
export class OfficesCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly max = OFFICE_NAME_MAX;
  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'offices', { memberId: params }), memberOfficesResponseSchema),
  });
  private readonly saved = signal<MemberOfficesResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly adding = signal(false);
  protected readonly ending = signal(false);
  protected readonly ended = signal<Office | null>(null);
  protected readonly busy = signal(false);
  protected readonly name = signal('');
  protected readonly validFrom = signal('');
  protected readonly validTo = signal('');
  protected readonly endOn = signal('');
  protected readonly validAdd = computed(() => !!this.name().trim() && !!this.validFrom() && (!this.validTo() || this.validTo() >= this.validFrom()));
  protected readonly validEnd = computed(() => !!this.endOn() && this.endOn() >= (this.ended()?.validFrom ?? ''));

  constructor() {
    effect(() => {
      if (!this.adding()) return;
      untracked(() => {
        this.name.set('');
        this.validFrom.set(this.data()?.today ?? '');
        this.validTo.set('');
      });
    });
  }

  protected startEnd(office: Office): void {
    this.ended.set(office);
    this.endOn.set(this.data()?.today ?? '');
    this.ending.set(true);
  }

  protected add(): void {
    if (!this.validAdd() || this.busy()) return;
    const body = { name: this.name().trim(), validFrom: this.validFrom(), validTo: this.validTo() || null };
    void runDialogSave({ busy: this.busy, open: this.adding }, () => this.post(() => this.api.post(apiUrl('members', 'addOffice', { memberId: this.memberId() }), body, memberOfficesResponseSchema)));
  }

  protected end(): void {
    const office = this.ended();
    if (!office || !this.validEnd() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.ending }, () =>
      this.post(() => this.api.post(apiUrl('members', 'endOffice', { memberId: this.memberId(), officeId: office.id }), { validTo: this.endOn() }, memberOfficesResponseSchema)),
    );
  }

  protected async remove(office: Office): Promise<void> {
    const done = await this.confirm.confirmedDelete(
      'members.offices.removeTitle',
      'members.offices.removeText',
      { name: office.name },
      () => this.api.post(apiUrl('members', 'removeOffice', { memberId: this.memberId(), officeId: office.id }), {}, memberOfficesResponseSchema),
      { success: { key: 'members.offices.removed' } },
    );
    if (done) this.saved.set(done.value);
  }

  private async post(request: () => Observable<MemberOfficesResponse>): Promise<boolean> {
    const done = await this.actions.runOnce(request, { success: { key: 'members.offices.saved' } });
    if (done) this.saved.set(done.value);
    return !!done;
  }
}
