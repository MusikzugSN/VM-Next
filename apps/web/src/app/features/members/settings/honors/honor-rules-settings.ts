import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePencil, lucidePlus, lucideTrash2 } from '@ng-icons/lucide';
import { apiUrl, createdResponseSchema, honorRulesResponseSchema, type HonorRule, type HonorRulesResponse, type VersionState } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton, VmSelect, VmTable, type VmBadgeTone } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { PageProblem } from '../../../../shared/ui/page-problem';
import { HonorConditions } from '../../ui/honor-conditions';
import { CreateVersionDialog, type NewStatuteVersion } from '../statute/create-version-dialog';
import { tomorrow } from '../statute/statute-settings';
import { HonorRuleDialog } from './honor-rule-dialog';

const STATE_TONES: Record<VersionState, VmBadgeTone> = { planned: 'warning', current: 'success', superseded: 'neutral' };

@Component({
  selector: 'vm-honor-rules-settings',
  imports: [TranslocoPipe, DatePipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, VmSelect, VmTable, PageProblem, HonorConditions, CreateVersionDialog, HonorRuleDialog],
  viewProviders: [provideIcons({ lucidePencil, lucidePlus, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './honor-rules-settings.html',
})
export class HonorRulesSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  protected readonly minDate = tomorrow();
  protected readonly selectedId = signal<string | undefined>(undefined);
  protected readonly resource = rxResource({
    params: () => ({ versionId: this.selectedId() }),
    stream: ({ params }) => this.api.get(apiUrl('memberSettings', 'honorRules'), honorRulesResponseSchema, params.versionId ? { versionId: params.versionId } : {}),
  });
  protected readonly data = linkedSignal<HonorRulesResponse | null>(() => (this.resource.hasValue() ? this.resource.value() : null));
  protected readonly editable = computed(() => this.data()?.version?.state === 'planned');
  protected readonly ruleNames = computed(() => Object.fromEntries((this.data()?.rules ?? []).map((r) => [r.key, r.name])));
  protected readonly typeNames = computed(() => Object.fromEntries((this.data()?.qualificationTypes ?? []).map((t) => [t.id, t.name])));

  protected readonly createOpen = signal(false);
  protected readonly ruleOpen = signal(false);
  protected readonly editing = signal<HonorRule | null>(null);

  protected tone(state: VersionState): VmBadgeTone {
    return STATE_TONES[state];
  }

  protected isNew(rule: HonorRule): boolean {
    const previous = this.data()?.previous;
    return !!previous && !previous.some((p) => p.key === rule.key);
  }

  protected edit(rule: HonorRule | null): void {
    this.editing.set(rule);
    this.ruleOpen.set(true);
  }

  protected readonly create = async (value: NewStatuteVersion): Promise<boolean> => {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'createHonorRuleVersion'), value, createdResponseSchema), {
      success: { key: 'members.statute.create.created' },
    });
    if (!done) return false;
    this.selectedId.set(done.value.id);
    this.resource.reload();
    return true;
  };

  protected async remove(rule: HonorRule): Promise<void> {
    const versionId = this.data()?.version?.id;
    if (!versionId) return;
    const done = await this.confirm.confirmedDelete(
      'members.honorRules.removeTitle',
      'members.honorRules.removeText',
      { name: rule.name },
      () => this.api.post(apiUrl('memberSettings', 'removeHonorRule', { versionId }), { key: rule.key }, honorRulesResponseSchema),
      { success: { key: 'members.honorRules.removed' } },
    );
    if (done) this.data.set(done.value);
  }

  protected async discard(): Promise<void> {
    const version = this.data()?.version;
    if (!version) return;
    if (!(await this.confirm.confirmDelete('members.statute.discardTitle', 'members.statute.discardText', { date: version.validFrom }))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('memberSettings', 'discardHonorRuleVersion', { versionId: version.id })), {
      success: { key: 'members.statute.discarded' },
    });
    if (done) {
      this.selectedId.set(undefined);
      this.resource.reload();
    }
  }
}
