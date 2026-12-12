import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert, lucideX } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, appPath, memberMasterDataResponseSchema, type Guardian, type MemberMasterDataResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmIconButton } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { GuardianDialog, type GuardianChoice } from '../ui/guardian-dialog';

@Component({
  selector: 'vm-guardians-card',
  imports: [RouterLink, TranslocoPipe, NgIcon, VmButton, VmCard, VmIconButton, GuardianDialog],
  viewProviders: [provideIcons({ lucideTriangleAlert, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guardians-card.html',
})
export class GuardiansCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input.required<string>();
  readonly data = input.required<MemberMasterDataResponse>();
  readonly canWrite = input(false);
  readonly markMissing = input(true);
  readonly updated = output<MemberMasterDataResponse>();

  protected readonly adding = signal(false);
  protected readonly excluded = computed(() => [this.memberId(), ...this.data().guardians.flatMap((g) => (g.memberId ? [g.memberId] : []))]);

  protected address(guardian: Guardian): string {
    const place = [guardian.postalCode, guardian.city].filter(Boolean).join(' ');
    return [guardian.street, place].filter(Boolean).join(', ');
  }

  protected link(memberId: string): string {
    return appPath(APP_ROUTES.members.member, { memberId });
  }

  protected readonly add = async (choice: GuardianChoice): Promise<boolean> => {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'addGuardian', { memberId: this.memberId() }), choice.input, memberMasterDataResponseSchema), {
      success: { key: 'members.guardians.added', params: { name: choice.name } },
    });
    if (done) this.updated.emit(done.value);
    return !!done;
  };

  protected async remove(guardian: Guardian): Promise<void> {
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('members', 'removeGuardian', { memberId: this.memberId() }), { relationId: guardian.id }, memberMasterDataResponseSchema),
      { success: { key: 'members.guardians.removed', params: { name: guardian.name } } },
    );
    if (done) this.updated.emit(done.value);
  }
}
