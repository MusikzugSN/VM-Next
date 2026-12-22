import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { MAX_LINEUP_COPIES, apiUrl, applyLineupTemplateResponseSchema, ensembleLineupResponseSchema } from '@vm-web/shared';

import { VmButton, VmCard, VmCheckbox, VmInput } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { autoSave } from '../../core/forms/auto-save';
import { AutoSaveForm } from '../../shared/ui/auto-save-form';
import { SaveState } from '../../shared/ui/save-state';
import { SessionStore } from '../../core/auth/session.store';
import { PluralPipe } from '../../core/i18n/plural.pipe';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { SectionProblem } from '../../shared/ui/section-problem';
import { clampCopies, lineupBody, toggleVoices, totalCopies, type LineupDraft } from './lineup-model';

@Component({
  selector: 'vm-lineup-editor',
  imports: [AutoSaveForm, SaveState, VmCard, VmButton, VmCheckbox, VmInput, NgIcon, TranslocoPipe, PluralPipe, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './lineup-editor.html',
})
export class LineupEditor {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  protected readonly voices = inject(VoiceContextStore);
  private readonly session = inject(SessionStore);

  readonly ensembleId = input.required<string>();
  readonly ensembleName = input('');
  readonly canEdit = input(false);
  readonly changed = output<void>();

  protected readonly maxCopies = MAX_LINEUP_COPIES;
  protected readonly canApplyTemplate = computed(() => this.canEdit() && this.session.can('voice.create'));
  protected readonly lineup = rxResource({
    params: () => this.ensembleId(),
    stream: ({ params }) => this.api.get(apiUrl('system', 'ensembleLineup', { ensembleId: params }), ensembleLineupResponseSchema),
  });
  protected readonly form = autoSave({
    initial: new Map() as LineupDraft,
    key: (draft) => [...draft].sort(([a], [b]) => a.localeCompare(b)),
    body: (draft: LineupDraft) => lineupBody(draft, this.voiceOrder()),
    save: (body) => this.api.postVoid(apiUrl('system', 'setLineup', { ensembleId: this.ensembleId() }), body),
    saved: () => this.reload(),
  });
  protected readonly draft = this.form.draft;
  protected readonly copiesTotal = computed(() => totalCopies(this.draft()));

  constructor() {
    effect(() => {
      if (!this.lineup.hasValue()) return;
      const saved: LineupDraft = new Map(this.lineup.value().voices.map((v) => [v.id, v.copies]));
      untracked(() => this.form.load(saved));
    });
  }

  protected toggleVoice(id: string): void {
    this.form.update((d) => toggleVoices(d, [id], !d.has(id)));
  }

  protected toggleInstrument(voices: readonly { id: string }[]): void {
    const on = !this.allOn(voices);
    this.form.update((d) =>
      toggleVoices(
        d,
        voices.map((v) => v.id),
        on,
      ),
      'now',
    );
  }

  protected allOn(voices: readonly { id: string }[]): boolean {
    return voices.length > 0 && voices.every((v) => this.draft().has(v.id));
  }

  protected setCopies(id: string, value: number): void {
    this.form.update((d) => new Map(d).set(id, clampCopies(value)));
  }

  protected async applyTemplate(): Promise<void> {
    const name = this.ensembleName();
    if (!(await this.confirm.confirm('print.setup.lineup.templateTitle', 'print.setup.lineup.templateText', { name }, 'print.setup.lineup.templateOk'))) return;
    await this.form.settle();
    this.form.discard();
    const done = await this.actions.runOnce(() =>
      this.api.post(apiUrl('system', 'applyLineupTemplate', { ensembleId: this.ensembleId() }), {}, applyLineupTemplateResponseSchema),
    );
    if (!done) return;
    this.actions.notify('print.setup.lineup.templateDone', { ...done.value });
    this.voices.reloadOptions();
    this.reload();
  }

  private voiceOrder(): string[] {
    return this.voices
      .options()
      .flatMap((group) => group.voices)
      .map((voice) => voice.id);
  }

  private reload(): void {
    this.lineup.reload();
    this.changed.emit();
  }
}
