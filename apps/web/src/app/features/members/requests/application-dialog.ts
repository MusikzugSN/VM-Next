import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, model, output, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { acceptApplicationResponseSchema, APP_ROUTES, apiUrl, appPath, applicationSchema, JOIN_LIMITS, type Application } from '@vm-web/shared';
import { VmBadge, VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { NgIcon } from '@ng-icons/core';

export function applicationTone(state: Application['state']): 'neutral' | 'success' | 'primary' | 'error' {
  return state === 'unconfirmed' ? 'neutral' : state === 'confirmed' ? 'success' : state === 'accepted' ? 'primary' : 'error';
}

@Component({
  selector: 'vm-application-dialog',
  imports: [NgIcon, TranslocoPipe, DatePipe, DecimalPipe, VmBadge, VmButton, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './application-dialog.html',
})
export class ApplicationDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);

  readonly open = model(false);
  readonly applicationId = input<string | null>(null);
  readonly decided = output<void>();

  protected readonly maxReason = JOIN_LIMITS.reason;
  protected readonly tone = applicationTone;
  protected readonly application = signal<Application | null>(null);
  protected readonly ensembleIds = signal<string[]>([]);
  protected readonly statusKey = signal('');
  protected readonly reason = signal('');
  protected readonly reasonMissing = signal(false);
  private readonly reasonInput = viewChild('reasonInput', { read: ElementRef<HTMLInputElement> });
  protected readonly busy = signal(false);
  protected readonly decidable = computed(() => this.application()?.state === 'confirmed');

  constructor() {
    effect(() => {
      const id = this.applicationId();
      if (this.open() && id) untracked(() => void this.load(id));
    });
  }

  protected toggleEnsemble(id: string, on: boolean): void {
    this.ensembleIds.update((list) => (on ? [...list, id] : list.filter((e) => e !== id)));
  }

  protected async accept(): Promise<void> {
    const a = this.application();
    if (!a || !this.statusKey() || this.busy()) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('requests', 'acceptApplication', { applicationId: a.id }), { ensembleIds: this.ensembleIds(), statusKey: this.statusKey() }, acceptApplicationResponseSchema), {
      busy: this.busy,
      success: { key: 'members.applications.accepted', params: { name: `${a.person.firstName} ${a.person.lastName}` } },
    });
    if (!done) return;
    this.open.set(false);
    this.decided.emit();
    if (done.value.canCreateAccount) void this.router.navigate([appPath(APP_ROUTES.members.member, { memberId: done.value.memberId })], { queryParams: { tab: 'privacy' } });
  }

  protected async reject(): Promise<void> {
    const a = this.application();
    if (!a || this.busy()) return;
    if (!this.reason().trim()) {
      this.reasonMissing.set(true);
      this.reasonInput()?.nativeElement.focus();
      return;
    }
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('requests', 'rejectApplication', { applicationId: a.id }), { reason: this.reason().trim() }), {
      busy: this.busy,
      success: { key: 'members.applications.rejected' },
    });
    if (!done) return;
    this.open.set(false);
    this.decided.emit();
  }

  protected async resend(): Promise<void> {
    const a = this.application();
    if (!a) return;
    await this.actions.runOnce(() => this.api.postVoid(apiUrl('requests', 'resendConfirmation', { applicationId: a.id }), {}), { busy: this.busy, success: { key: 'members.applications.resent' } });
  }

  private async load(id: string): Promise<void> {
    this.application.set(null);
    const done = await this.actions.run(() => firstValueFrom(this.api.get(apiUrl('requests', 'application', { applicationId: id }), applicationSchema)));
    if (!done) {
      this.open.set(false);
      return;
    }
    this.application.set(done.value);
    this.ensembleIds.set([]);
    this.statusKey.set(done.value.startStatus?.key ?? done.value.statuses[0]?.key ?? '');
    this.reason.set('');
    this.reasonMissing.set(false);
  }
}
