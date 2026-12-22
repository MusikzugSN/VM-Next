import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { SHORT_NAME_MAX, SPHERES, type CategoryDirection, type Ref, type Sphere } from '@vm-web/shared';
import { VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { ToggleField } from '../../../shared/ui/toggle-field';
import { saveRequest, type MasterDataItem, type MasterDataKind } from './master-data';

@Component({
  selector: 'vm-master-data-dialog',
  imports: [TranslocoPipe, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, FormDialog, ToggleField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './master-data-dialog.html',
})
export class MasterDataDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly kind = input.required<MasterDataKind>();
  readonly item = input<MasterDataItem | null>(null);
  readonly ensembles = input.required<readonly Ref[]>();
  readonly saved = output<void>();

  protected readonly nameMax = SHORT_NAME_MAX;
  protected readonly spheres = SPHERES;
  protected readonly directions: readonly CategoryDirection[] = ['income', 'expense'];
  protected readonly name = signal('');
  protected readonly direction = signal<CategoryDirection>('income');
  protected readonly sphere = signal<Sphere>('ideal');
  protected readonly ensembleId = signal('');
  protected readonly finished = signal(false);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly titleKey = computed(() => (this.item() ? 'common.actions.editNamed' : `accounting.settings.create.${this.kind()}`));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const item = this.item();
        this.name.set(item?.name ?? '');
        this.direction.set(item?.direction ?? 'income');
        this.sphere.set(item?.sphere ?? 'ideal');
        this.ensembleId.set(item?.ensemble?.id ?? '');
        this.finished.set(item?.finished ?? false);
        this.errors.set({});
      });
    });
  }

  protected submit(): void {
    const name = this.name().trim();
    const item = { name, archived: this.item()?.archived ?? false, direction: this.direction(), sphere: this.sphere(), ensembleId: this.ensembleId() || null, finished: this.finished() };
    const { url, body } = saveRequest(this.kind(), this.item()?.id ?? null, item);
    this.errors.set({});
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.postVoid(url, body), {
        success: { key: this.item() ? 'accounting.settings.saved' : 'accounting.settings.created', params: { name } },
        onProblem: (problem) => this.showProblems(problem),
      });
      if (done) this.saved.emit();
      return !!done;
    });
  }

  private showProblems(problem: unknown): boolean {
    if (!isApiProblem(problem)) return false;
    this.errors.set(problem.code === 'name-taken' ? { name: 'name_taken' } : problem.fieldErrors());
    return Object.keys(this.errors()).length > 0;
  }
}
