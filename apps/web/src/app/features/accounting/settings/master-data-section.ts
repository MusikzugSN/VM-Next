import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import type { Ref } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmIconButton, VmTable } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { MasterDataDialog } from './master-data-dialog';
import { saveRequest, valuesOf, type MasterDataItem, type MasterDataKind } from './master-data';

@Component({
  selector: 'vm-master-data-section',
  imports: [TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmIconButton, VmTable, MasterDataDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  templateUrl: './master-data-section.html',
})
export class MasterDataSection {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly kind = input.required<MasterDataKind>();
  readonly items = input.required<readonly MasterDataItem[]>();
  readonly ensembles = input.required<readonly Ref[]>();
  readonly changed = output<void>();

  protected readonly active = computed(() => this.items().filter((item) => !item.archived));
  protected readonly archived = computed(() => this.items().filter((item) => item.archived));
  protected readonly dialog = signal(false);
  protected readonly current = signal<MasterDataItem | null>(null);

  protected edit(item: MasterDataItem | null): void {
    this.current.set(item);
    this.dialog.set(true);
  }

  protected async setArchived(item: MasterDataItem, archived: boolean): Promise<void> {
    const { url, body } = saveRequest(this.kind(), item.id, { ...valuesOf(item), archived });
    const done = await this.actions.runOnce(() => this.api.postVoid(url, body), {
      success: { key: archived ? 'accounting.accounts.archiveDone' : 'accounting.accounts.restoreDone', params: { name: item.name }, undo: () => void this.setArchived(item, !archived) },
    });
    if (done) this.changed.emit();
  }
}
