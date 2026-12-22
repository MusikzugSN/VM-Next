import { SHORT_NAME_MAX } from '@vm-web/shared';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  createdResponseSchema,
  ensembleListResponseSchema,
  ensembleOptionsResponseSchema,
  type EnsembleListItem,
} from '@vm-web/shared';

import { VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, VmSwitch } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ListState } from '../../../shared/ui/list-state';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { nameProblemCode } from '../../../shared/ui/name-dialog';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';
import { ToggleField } from '../../../shared/ui/toggle-field';
import { selectOr } from '../../../core/util/resource-value';

@Component({
  selector: 'vm-system-ensembles-page',
  imports: [VmSwitch, VmCard, VmField, VmFieldError, VmFieldLabel, ToggleField, TreeLabelPipe, RouterLink, NgIcon, TranslocoPipe, PluralPipe, VmButton, VmInput, VmSelect, ListState, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ensembles-page.html',
})
export class EnsemblesPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);

  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly canCreate = computed(() => this.session.can('ensemble.create'));
  protected readonly canApplyTemplate = computed(() => this.session.can('voice.create'));
  protected readonly canEdit = computed(() => this.session.can('ensemble.edit'));
  protected readonly includeArchived = signal(false);
  protected readonly creating = signal(false);
  protected readonly newName = signal('');
  protected readonly nameProblem = signal<string | null>(null);
  protected readonly newParentId = signal('');
  protected readonly applyTemplate = signal(true);
  protected readonly busy = signal(false);

  protected readonly list = cursorList({
    params: () => this.includeArchived(),
    fetch: (includeArchived, cursor) =>
      this.api.get(apiUrl('system', 'ensembleList'), ensembleListResponseSchema, { cursor, includeArchived: includeArchived ? 'true' : undefined }),
  });
  private readonly options = rxResource({
    params: () => this.canCreate() || undefined,
    stream: () => this.api.get(apiUrl('system', 'ensembleOptions'), ensembleOptionsResponseSchema),
  });
  protected readonly parents = computed(() => selectOr(this.options, (v) => v.items, []));

  protected link(e: EnsembleListItem): string {
    return appPath(APP_ROUTES.system.ensemble, { ensembleId: e.id });
  }

  protected startCreate(): void {
    this.newName.set('');
    this.nameProblem.set(null);
    this.newParentId.set(this.parents()[0]?.id ?? '');
    this.applyTemplate.set(true);
    this.creating.set(true);
  }

  protected create(): void {
    const name = this.newName().trim();
    if (!name || !this.newParentId() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.creating }, () => this.actions.withFieldProblems((problem) => this.showNameProblem(problem), () => this.save(name)));
  }

  protected editName(value: string): void {
    this.newName.set(value);
    this.nameProblem.set(null);
  }

  private showNameProblem(problem: unknown): boolean {
    const code = nameProblemCode(problem);
    if (code) this.nameProblem.set(code);
    return !!code;
  }

  private async save(name: string): Promise<boolean> {
    const done = await this.actions.runOnce(
      () =>
        this.api.post(apiUrl('system', 'createEnsemble'), { name, parentId: this.newParentId(), applyLineupTemplate: this.canApplyTemplate() && this.applyTemplate() }, createdResponseSchema),
      { success: { key: 'system.ensembles.created', params: { name } } },
    );
    if (done) this.changed();
    return !!done;
  }

  protected async setArchived(e: EnsembleListItem, archive: boolean): Promise<void> {
    const route = archive ? 'archiveEnsemble' : 'unarchiveEnsemble';
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', route, { ensembleId: e.id })), {
      success: { key: archive ? 'system.ensembles.archivedDone' : 'system.ensembles.unarchivedDone', params: { name: e.name } },
    });
    if (done) this.changed();
  }

  private changed(): void {
    this.list.reload();
    this.options.reload();
    void this.session.reload();
  }
}
