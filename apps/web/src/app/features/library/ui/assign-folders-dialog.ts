import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  apiUrl,
  FOLDER_ADD_SCORES_MAX,
  FOLDER_NUMBER_MAX,
  folderAddScoresResponseSchema,
  folderNumberingResponseSchema,
  type FolderListItem,
  type FolderNumberingResponse,
} from '@vm-web/shared';
import { firstValueFrom } from 'rxjs';

import { VmButton, VmField, VmFieldError, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { ApiProblem } from '../../../core/api/api-problem';
import { pluralKey } from '../../../core/i18n/plural.pipe';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { addScoresBody, entryErrors, previewFits, previewNumbers, startError, validStartNumber, type AssignScore, type NumberPreview } from './assign-folders-model';
import { FolderChoice } from './folder-choice';
import { NgIcon } from '@ng-icons/core';

interface FolderPlan {
  folder: FolderListItem;
  numbering: FolderNumberingResponse | null;
  failed: boolean;
  startNumber: string;
  manual: Record<string, string>;
  errors: Record<string, string>;
  startError: string | null;
}

export interface AssignedFolders {
  added: number;
  skipped: number;
  folders: number;
}

@Component({
  selector: 'vm-assign-folders-dialog',
  imports: [NgIcon, TranslocoPipe, VmButton, VmField, VmFieldError, VmFieldLabel, VmInput, FormDialog, FolderChoice],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './assign-folders-dialog.html',
})
export class AssignFoldersDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly scores = input.required<readonly AssignScore[]>();
  readonly assigned = output<AssignedFolders>();

  protected readonly numberMax = FOLDER_NUMBER_MAX;
  protected readonly scoreMax = FOLDER_ADD_SCORES_MAX;
  protected readonly chosen = signal<readonly FolderListItem[]>([]);
  protected readonly plans = signal<Record<string, FolderPlan>>({});
  protected readonly busy = signal(false);
  protected readonly items = signal<readonly AssignScore[]>([]);

  protected readonly tooMany = computed(() => this.items().length > FOLDER_ADD_SCORES_MAX);
  protected readonly blocks = computed(() =>
    this.chosen().map((folder) => {
      const plan = this.plans()[folder.id];
      const preview: NumberPreview | null = plan?.numbering ? previewNumbers(this.items(), plan.numbering, plan.startNumber, plan.manual) : null;
      const startCode = !plan || validStartNumber(plan.startNumber) ? (preview && !previewFits(preview) ? 'number_too_long' : plan?.startError ?? null) : 'invalid';
      return { folder, plan, preview, startCode };
    }),
  );
  protected readonly canSubmit = computed(
    () => !this.tooMany() && this.items().length > 0 && this.blocks().length > 0 && this.blocks().every((b) => b.preview !== null && b.startCode === null),
  );

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.items.set([...this.scores()]);
        this.chosen.set([]);
        this.plans.set({});
      });
    });
    effect(() => {
      const chosen = this.chosen();
      untracked(() => {
        const current = this.plans();
        const next: Record<string, FolderPlan> = {};
        for (const folder of chosen) next[folder.id] = current[folder.id] ?? { folder, numbering: null, failed: false, startNumber: '', manual: {}, errors: {}, startError: null };
        this.plans.set(next);
        for (const folder of chosen) if (!current[folder.id]) void this.loadNumbering(folder.id);
      });
    });
  }

  protected async loadNumbering(folderId: string): Promise<void> {
    this.patch(folderId, { failed: false });
    try {
      const numbering = await firstValueFrom(
        this.api.get(apiUrl('folders', 'numbering', { folderId }), folderNumberingResponseSchema, { scoreId: this.items().map((s) => s.id) }),
      );
      this.patch(folderId, { numbering });
    } catch {
      this.patch(folderId, { failed: true });
    }
  }

  protected setStart(folderId: string, startNumber: string): void {
    this.patch(folderId, { startNumber, startError: null });
  }

  protected setNumber(folderId: string, scoreId: string, value: string): void {
    const plan = this.plans()[folderId];
    if (!plan) return;
    const errors = { ...plan.errors };
    delete errors[scoreId];
    this.patch(folderId, { manual: { ...plan.manual, [scoreId]: value }, errors });
  }

  protected isManual(plan: FolderPlan, scoreId: string): boolean {
    return !!plan.manual[scoreId]?.trim();
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.busy()) return;
    this.busy.set(true);
    const total = { added: 0, skipped: 0, folders: 0 };
    try {
      for (const folder of [...this.chosen()]) {
        const plan = this.plans()[folder.id];
        const result = await this.actions.run(
          () => firstValueFrom(this.api.post(apiUrl('folders', 'addScores', { folderId: folder.id }), addScoresBody(this.items(), plan.startNumber, plan.manual), folderAddScoresResponseSchema)),
          { onProblem: (error) => this.showErrors(folder.id, error) },
        );
        if (!result) {
          if (total.folders) this.notify(total);
          return;
        }
        total.added += result.value.added.length;
        total.skipped += result.value.skipped.length;
        total.folders += 1;
        this.chosen.update((current) => current.filter((f) => f.id !== folder.id));
      }
      this.notify(total);
      this.open.set(false);
    } finally {
      this.busy.set(false);
    }
  }

  private notify(total: AssignedFolders): void {
    this.actions.notify(pluralKey('library.assignFolders.done', total.added), { count: total.added });
    if (total.skipped) this.actions.notify(pluralKey('library.assignFolders.skipped', total.skipped), { count: total.skipped });
    this.assigned.emit(total);
  }

  private showErrors(folderId: string, error: unknown): boolean {
    if (!(error instanceof ApiProblem) || error.code !== 'validation-failed') return false;
    const fieldErrors = error.fieldErrors();
    const errors = entryErrors(this.items(), fieldErrors);
    const start = startError(fieldErrors);
    if (!Object.keys(errors).length && !start) return false;
    this.patch(folderId, { errors, startError: start });
    return true;
  }

  private patch(folderId: string, change: Partial<FolderPlan>): void {
    this.plans.update((plans) => (plans[folderId] ? { ...plans, [folderId]: { ...plans[folderId], ...change } } : plans));
  }
}
