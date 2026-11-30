import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import {
  apiUrl,
  createdResponseSchema,
  saveStatuteVersionBodySchema,
  statuteVersionDetailsResponseSchema,
  statuteVersionsResponseSchema,
  STATUTE_LIMITS,
  type StatuteContent,
  type StatuteVersionItem,
  type VersionState,
} from '@vm-web/shared';

import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, type VmBadgeTone } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../../core/actions/action-runner';
import { ApiClient } from '../../../../core/api/api-client';
import { focusFirstInvalid } from '../../../../core/util/focus-invalid';
import { selectOr } from '../../../../core/util/resource-value';
import { PageProblem } from '../../../../shared/ui/page-problem';
import { CreateVersionDialog, type NewStatuteVersion } from './create-version-dialog';
import { StatuteForm } from './statute-form';

const STATE_TONES: Record<VersionState, VmBadgeTone> = { planned: 'warning', current: 'success', superseded: 'neutral' };

export function defaultVersion(items: readonly StatuteVersionItem[]): string | null {
  return (items.find((v) => v.state === 'planned') ?? items.find((v) => v.state === 'current') ?? items[0])?.id ?? null;
}

export function tomorrow(now: Date = new Date()): string {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
}

@Component({
  selector: 'vm-statute-settings',
  imports: [DatePipe, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, PageProblem, StatuteForm, CreateVersionDialog],
  viewProviders: [provideIcons({ lucidePlus })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './statute-settings.html',
})
export class StatuteSettings {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly focusInvalid = focusFirstInvalid();

  protected readonly noteMax = STATUTE_LIMITS.note;
  protected readonly minDate = tomorrow();

  protected readonly versions = rxResource({
    stream: () => this.api.get(apiUrl('memberSettings', 'statuteVersions'), statuteVersionsResponseSchema),
  });
  protected readonly items = computed(() => selectOr(this.versions, (v) => v.items, [] as StatuteVersionItem[]));

  protected readonly selectedId = linkedSignal<readonly StatuteVersionItem[], string | null>({
    source: this.items,
    computation: (items, previous) => (previous?.value && items.some((v) => v.id === previous.value) ? previous.value : defaultVersion(items)),
  });

  protected readonly details = rxResource({
    params: () => this.selectedId() ?? undefined,
    stream: ({ params }) => this.api.get(apiUrl('memberSettings', 'statuteVersion', { versionId: params }), statuteVersionDetailsResponseSchema),
  });
  private readonly loaded = computed(() => (this.details.hasValue() ? this.details.value() : null));

  protected readonly content = linkedSignal<StatuteContent | null>(() => this.loaded()?.content ?? null);
  protected readonly validFrom = linkedSignal(() => this.loaded()?.validFrom ?? '');
  protected readonly note = linkedSignal(() => this.loaded()?.note ?? '');
  protected readonly textErrors = linkedSignal<ReadonlySet<string>>(() => (this.loaded(), new Set<string>()));
  protected readonly invalid = linkedSignal<ReadonlySet<string>>(() => (this.loaded(), new Set<string>()));
  protected readonly showErrors = linkedSignal(() => (this.loaded(), false));

  protected readonly editable = computed(() => this.loaded()?.state === 'planned');
  protected readonly dirty = computed(() => {
    const loaded = this.loaded();
    if (!loaded) return false;
    return JSON.stringify(this.content()) !== JSON.stringify(loaded.content) || this.validFrom() !== loaded.validFrom || (this.note().trim() || null) !== loaded.note;
  });

  protected readonly createOpen = signal(false);

  protected tone(state: VersionState): VmBadgeTone {
    return STATE_TONES[state];
  }

  protected select(id: string): void {
    this.selectedId.set(id);
  }

  protected setContent(content: StatuteContent): void {
    this.content.set(content);
  }

  protected async save(): Promise<void> {
    const loaded = this.loaded();
    const content = this.content();
    if (!loaded || !content) return;
    const parsed = saveStatuteVersionBodySchema.safeParse({ validFrom: this.validFrom(), note: this.note().trim() || null, content });
    const paths = new Set(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.filter((p) => p !== 'content').join('.')));
    if (this.validFrom() < this.minDate) paths.add('validFrom');
    if (!parsed.success || paths.size > 0 || this.textErrors().size > 0) {
      this.invalid.set(paths);
      this.showErrors.set(true);
      this.focusInvalid(this.host.nativeElement);
      return;
    }
    const done = await this.actions.runOnce(
      () => this.api.post(apiUrl('memberSettings', 'saveStatuteVersion', { versionId: loaded.id }), parsed.data, statuteVersionDetailsResponseSchema),
      { success: { key: 'members.statute.saved' } },
    );
    if (!done) return;
    this.details.set(done.value);
    this.versions.reload();
  }

  protected reset(): void {
    const loaded = this.loaded();
    if (!loaded) return;
    this.content.set(loaded.content);
    this.validFrom.set(loaded.validFrom);
    this.note.set(loaded.note ?? '');
    this.textErrors.set(new Set());
    this.invalid.set(new Set());
    this.showErrors.set(false);
  }

  protected async discard(): Promise<void> {
    const loaded = this.loaded();
    if (!loaded) return;
    const done = await this.confirm.confirmedDelete(
      'members.statute.discardTitle',
      'members.statute.discardText',
      { date: loaded.validFrom.split('-').reverse().join('.') },
      () => this.api.postVoid(apiUrl('memberSettings', 'discardStatuteVersion', { versionId: loaded.id })),
      { success: { key: 'members.statute.discarded' } },
    );
    if (!done) return;
    this.selectedId.set(null);
    this.versions.reload();
  }

  protected readonly create = async (value: NewStatuteVersion): Promise<boolean> => {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('memberSettings', 'createStatuteVersion'), value, createdResponseSchema), {
      success: { key: 'members.statute.create.created' },
    });
    if (!done) return false;
    this.selectedId.set(done.value.id);
    this.versions.reload();
    return true;
  };
}
