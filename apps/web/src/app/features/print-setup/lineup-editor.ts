import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideWandSparkles } from '@ng-icons/lucide';
import { MAX_LINEUP_COPIES, apiUrl, applyLineupTemplateResponseSchema, ensembleLineupResponseSchema } from '@vm-web/shared';

import { VmButton, VmCard, VmCheckbox, VmInput } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { PluralPipe } from '../../core/i18n/plural.pipe';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { PageProblem } from '../../shared/ui/page-problem';
import { clampCopies, lineupBody, sameLineup, toggleVoices, totalCopies, type LineupDraft } from './lineup-model';

@Component({
  selector: 'vm-lineup-editor',
  imports: [VmCard, VmButton, VmCheckbox, VmInput, NgIcon, TranslocoPipe, PluralPipe, PageProblem],
  viewProviders: [provideIcons({ lucideWandSparkles })],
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
  protected readonly draft = signal<LineupDraft>(new Map());
  private readonly saved = computed<LineupDraft>(() => new Map(this.lineup.hasValue() ? this.lineup.value().voices.map((v) => [v.id, v.copies]) : []));
  protected readonly dirty = computed(() => !sameLineup(this.saved(), this.draft()));
  protected readonly copiesTotal = computed(() => totalCopies(this.draft()));

  constructor() {
    effect(() => {
      const saved = this.saved();
      untracked(() => this.draft.set(saved));
    });
  }

  protected toggleVoice(id: string): void {
    this.draft.update((d) => toggleVoices(d, [id], !d.has(id)));
  }

  protected toggleInstrument(voices: readonly { id: string }[]): void {
    const on = !this.allOn(voices);
    this.draft.update((d) =>
      toggleVoices(
        d,
        voices.map((v) => v.id),
        on,
      ),
    );
  }

  protected allOn(voices: readonly { id: string }[]): boolean {
    return voices.length > 0 && voices.every((v) => this.draft().has(v.id));
  }

  protected setCopies(id: string, value: number): void {
    this.draft.update((d) => new Map(d).set(id, clampCopies(value)));
  }

  protected async save(): Promise<void> {
    const order = this.voices
      .options()
      .flatMap((g) => g.voices)
      .map((v) => v.id);
    const body = lineupBody(this.draft(), order);
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'setLineup', { ensembleId: this.ensembleId() }), body), {
      success: { key: 'print.setup.lineup.saved' },
    });
    if (done) this.reload();
  }

  protected async applyTemplate(): Promise<void> {
    const name = this.ensembleName();
    if (!(await this.confirm.confirm('print.setup.lineup.templateTitle', 'print.setup.lineup.templateText', { name }, 'print.setup.lineup.templateOk'))) return;
    const done = await this.actions.runOnce(() =>
      this.api.post(apiUrl('system', 'applyLineupTemplate', { ensembleId: this.ensembleId() }), {}, applyLineupTemplateResponseSchema),
    );
    if (!done) return;
    this.actions.notify('print.setup.lineup.templateDone', { ...done.value });
    this.voices.reloadOptions();
    this.reload();
  }

  private reload(): void {
    this.lineup.reload();
    this.changed.emit();
  }
}
