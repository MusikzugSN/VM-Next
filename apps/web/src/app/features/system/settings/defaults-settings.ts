import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert } from '@ng-icons/lucide';
import { apiUrl, configDefaultOptionsResponseSchema, type ConfigResponse } from '@vm-web/shared';

import { VmCard, VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { AutoSaveForm } from '../../../shared/ui/auto-save-form';
import { SaveState } from '../../../shared/ui/save-state';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';

interface DefaultsForm {
  ensembleId: string;
  roleId: string;
}

@Component({
  selector: 'vm-defaults-settings',
  imports: [AutoSaveForm, SaveState, VmCard, VmField, VmFieldLabel, TreeLabelPipe, NgIcon, TranslocoPipe, VmSelect],
  viewProviders: [provideIcons({ lucideTriangleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './defaults-settings.html',
})
export class DefaultsSettings {
  private readonly api = inject(ApiClient);

  readonly config = input.required<ConfigResponse>();
  readonly readonly = input(false);
  readonly changed = output<void>();

  protected readonly options = rxResource({
    stream: () => this.api.get(apiUrl('system', 'configDefaultOptions'), configDefaultOptionsResponseSchema),
  });
  protected readonly form = autoSave({
    initial: { ensembleId: '', roleId: '' },
    body: ({ ensembleId, roleId }: DefaultsForm) => ({ defaultEnsembleId: ensembleId || null, defaultRoleId: roleId || null }),
    save: (body) => this.api.postVoid(apiUrl('system', 'updateDefaults'), body),
    saved: () => this.changed.emit(),
  });
  protected readonly ensembleId = computed(() => this.form.draft().ensembleId);
  protected readonly roleId = computed(() => this.form.draft().roleId);
  protected readonly dirty = computed(() => {
    const d = this.config().defaults;
    return (d.defaultEnsemble?.id ?? '') !== this.ensembleId() || (d.defaultRole?.id ?? '') !== this.roleId();
  });
  protected readonly warning = computed(() => {
    const role = this.options.hasValue() ? this.options.value().roles.find((r) => r.id === this.roleId()) : undefined;
    return role ? role.hasClubPermissions : this.config().warnings.includes('default-role-has-club-permissions') && !this.dirty();
  });

  constructor() {
    effect(() => {
      const d = this.config().defaults;
      untracked(() => this.form.load({ ensembleId: d.defaultEnsemble?.id ?? '', roleId: d.defaultRole?.id ?? '' }));
    });
  }

  protected set(change: Partial<DefaultsForm>): void {
    this.form.update((draft) => ({ ...draft, ...change }), 'now');
  }
}
