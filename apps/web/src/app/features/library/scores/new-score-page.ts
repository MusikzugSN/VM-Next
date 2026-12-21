import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_QUERY, APP_ROUTES, apiUrl, appPath, createdResponseSchema, splitFolderNumber } from '@vm-web/shared';

import { VmButton } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { focusFirstInvalid } from '../../../core/util/focus-invalid';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { LibraryOptions } from '../library-options';
import { NewScoreFolders, type NewScoreFolder } from './new-score-folders';
import { ScoreForm } from './score-form';
import { buildScoreBody, emptyScoreForm, type ScoreFormErrors, type ScoreFormInput } from './score-form-model';

@Component({
  selector: 'vm-library-new-score-page',
  imports: [RouterLink, NgIcon, TranslocoPipe, VmButton, ScoreForm, NewScoreFolders],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-score-page.html',
})
export class NewScorePage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);
  protected readonly options = inject(LibraryOptions);
  private readonly session = inject(SessionStore);

  protected readonly scoresPath = APP_ROUTES.library.scores;
  protected readonly form = signal<ScoreFormInput>(emptyScoreForm());
  protected readonly errors = signal<ScoreFormErrors>({});
  protected readonly folders = signal<readonly NewScoreFolder[]>([]);
  protected readonly canAssignFolders = () => this.session.can('folder.edit');
  private readonly focusInvalid = focusFirstInvalid();
  protected readonly saving = signal(false);
  private readonly submitted = signal(false);
  protected readonly hasErrors = () => Object.keys(this.errors()).length > 0;

  constructor() {
    effect(() => {
      const input = this.form();
      if (untracked(this.submitted)) this.errors.set(buildScoreBody(input, untracked(this.options.fields)).errors);
    });
  }

  protected async save(): Promise<void> {
    const { body, errors } = buildScoreBody(this.form(), this.options.fields());
    this.submitted.set(true);
    this.errors.set(errors);
    if (!body) {
      this.focusInvalid();
      return;
    }
    const folders = this.folders().map(({ folder, number }) => (number.trim() ? { folderId: folder.id, ...splitFolderNumber(number) } : { folderId: folder.id }));
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('scores', 'createScore'), { ...body, folders }, createdResponseSchema), {
      busy: this.saving,
      success: { key: 'library.form.created', params: { title: body.title } },
      onProblem: fieldProblemHandler(this.errors, this.focusInvalid),
    });
    if (!done) return;
    const scorePath = appPath(APP_ROUTES.library.score, { scoreId: done.value.id });
    void this.router.navigate([scorePath], folders.length ? { queryParams: { [APP_QUERY.tab]: 'folders' } } : {});
  }
}
