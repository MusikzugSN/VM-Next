import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTrash2 } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, HONOR_AWARDERS, HONOR_LIMITS, memberHonorsResponseSchema, type HonorAwarder, type MemberHonorsResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';

type Received = MemberHonorsResponse['received'][number];
const OTHER = '';

@Component({
  selector: 'vm-honors-card',
  imports: [RouterLink, TranslocoPipe, DatePipe, NgIcon, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect, FormDialog, PageProblem],
  viewProviders: [provideIcons({ lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './honors-card.html',
})
export class HonorsCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly awarders = HONOR_AWARDERS;
  protected readonly max = HONOR_LIMITS.occasion;
  protected readonly rulesPath = APP_ROUTES.members.settings;
  protected readonly canSeeRules = computed(() => this.session.can('member.settings-read'));
  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'honors', { memberId: params }), memberHonorsResponseSchema),
  });
  private readonly saved = signal<MemberHonorsResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly ruleKey = signal(OTHER);
  protected readonly name = signal('');
  protected readonly awardedBy = signal<HonorAwarder>('club');
  protected readonly awardedOn = signal('');
  protected readonly occasion = signal('');
  protected readonly valid = computed(() => (this.ruleKey() !== OTHER || !!this.name().trim()) && !!this.awardedOn());

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const data = this.data();
        this.ruleKey.set(data?.upcoming.find((u) => u.due)?.ruleKey ?? data?.rules[0]?.key ?? OTHER);
        this.name.set('');
        this.awardedBy.set('club');
        this.awardedOn.set(data?.today ?? '');
        this.occasion.set('');
      });
    });
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const rule = this.ruleKey() !== OTHER;
    const body = { ruleKey: rule ? this.ruleKey() : null, name: rule ? null : this.name().trim(), awardedBy: this.awardedBy(), awardedOn: this.awardedOn(), occasion: this.occasion().trim() || null };
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'addHonor', { memberId: this.memberId() }), body, memberHonorsResponseSchema), {
        success: { key: 'members.honors.saved' },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }

  protected async remove(honor: Received): Promise<void> {
    const done = await this.confirm.confirmedDelete(
      'members.honors.removeTitle',
      'members.honors.removeText',
      { name: honor.name },
      () => this.api.post(apiUrl('members', 'removeHonor', { memberId: this.memberId(), honorId: honor.id }), {}, memberHonorsResponseSchema),
      { success: { key: 'members.honors.removed' } },
    );
    if (done) this.saved.set(done.value);
  }
}
