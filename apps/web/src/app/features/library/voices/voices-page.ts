import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowDown, lucideArrowUp, lucideGripVertical, lucidePencil, lucidePlus, lucideTrash2 } from '@ng-icons/lucide';
import { apiUrl, voiceListResponseSchema, type VoiceListResponse } from '@vm-web/shared';

import { VmBadge, VmButton, VmCard, VmIconButton } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ViewportService } from '../../../core/layout/viewport';
import { KeepFocus } from '../../../shared/ui/keep-focus';
import { NameDialog } from '../../../shared/ui/name-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';
import { SearchField } from '../../../shared/ui/search-field';
import { VoiceDialog, type VoiceDialogTarget } from './voice-dialog';
import { moveItem } from '../../../core/util/move-item';
import { VoiceContextStore } from '../../../core/voices/voice-context.store';
import { filterGroups } from '../../../core/voices/voice-groups';
import { selectOr } from '../../../core/util/resource-value';

type Group = VoiceListResponse['groups'][number];
type Voice = Group['voices'][number];

export function filterVoiceList(groups: readonly Group[], search: string): Group[] {
  return filterGroups<Voice, Group>(groups, search, (v, hit) => hit(v.name) || v.substitutes.some((s) => hit(s.name)));
}

@Component({
  selector: 'vm-library-voices-page',
  imports: [CdkDrag, CdkDragHandle, CdkDropList, VmBadge, VmCard, NgIcon, TranslocoPipe, PluralPipe, VmButton, VmIconButton, NameDialog, PageProblem, SearchField, VoiceDialog, KeepFocus],
  viewProviders: [provideIcons({ lucidePlus, lucidePencil, lucideTrash2, lucideArrowUp, lucideArrowDown, lucideGripVertical })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './voices-page.html',
})
export class VoicesPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);
  private readonly voiceContext = inject(VoiceContextStore);
  protected readonly viewport = inject(ViewportService);

  protected readonly canCreate = computed(() => this.session.can('voice.create'));
  protected readonly canEdit = computed(() => this.session.can('voice.edit'));
  protected readonly canDelete = computed(() => this.session.can('voice.delete'));

  protected readonly list = rxResource({ stream: () => this.api.get(apiUrl('voices', 'voiceList'), voiceListResponseSchema) });
  protected readonly groups = computed(() => selectOr(this.list, (v) => v.groups, []));
  protected readonly search = signal('');
  protected readonly shown = computed(() => filterVoiceList(this.groups(), this.search()));
  protected readonly voiceCount = computed(() => this.groups().reduce((sum, g) => sum + g.voices.length, 0));
  protected readonly canReorder = computed(() => this.canEdit() && !this.search().trim());

  protected readonly dialogOpen = signal(false);
  protected readonly dialogTarget = signal<VoiceDialogTarget | null>(null);
  protected readonly newVoiceInstrument = signal<string | null>(null);
  protected readonly renaming = signal<Group | null>(null);
  protected readonly renameOpen = signal(false);

  protected reload(): void {
    this.list.reload();
    this.voiceContext.reloadAll();
  }

  protected create(instrument: string | null = null): void {
    this.newVoiceInstrument.set(instrument);
    this.dialogTarget.set(null);
    this.dialogOpen.set(true);
  }

  protected edit(group: Group, voice: Voice): void {
    this.dialogTarget.set({ voice, instrumentName: group.instrument.name });
    this.dialogOpen.set(true);
  }

  protected async remove(voice: Voice): Promise<void> {
    const done = await this.confirm.confirmedDelete('library.voices.deleteTitle', 'library.voices.deleteText', { name: voice.name }, () => this.api.postVoid(apiUrl('voices', 'deleteVoice', { voiceId: voice.id })), {
      success: { key: 'library.voices.deleted', params: { name: voice.name } },
    });
    if (done) this.reload();
  }

  protected startRename(group: Group): void {
    this.renaming.set(group);
    this.renameOpen.set(true);
  }

  protected readonly renameInstrument = async (name: string): Promise<boolean> => {
    const group = this.renaming();
    if (!group) return false;
    const done = await this.actions.runOnce(() =>
      this.api.postVoid(apiUrl('voices', 'renameInstrument', { instrumentId: group.instrument.id }), { name }),
    );
    if (done) this.reload();
    return !!done;
  };

  protected async moveInstrument(index: number, delta: -1 | 1): Promise<void> {
    const ids = moveItem(this.groups().map((g) => g.instrument.id), index, delta);
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('voices', 'reorderInstruments'), { instrumentIds: ids }));
    if (done) this.reload();
  }

  protected moveVoice(group: Group, index: number, delta: -1 | 1): Promise<void> {
    return this.saveVoiceOrder(group, moveItem(group.voices, index, delta));
  }

  protected async dropVoice(group: Group, { previousIndex, currentIndex }: Pick<CdkDragDrop<unknown>, 'previousIndex' | 'currentIndex'>): Promise<void> {
    if (previousIndex === currentIndex) return;
    const voices = [...group.voices];
    moveItemInArray(voices, previousIndex, currentIndex);
    await this.saveVoiceOrder(group, voices);
  }

  private async saveVoiceOrder({ instrument }: Group, voices: Voice[]): Promise<void> {
    this.list.update((list) => list && { ...list, groups: list.groups.map((g) => (g.instrument.id === instrument.id ? { ...g, voices } : g)) });
    const done = await this.actions.runOnce(() =>
      this.api.postVoid(apiUrl('voices', 'reorderVoices', { instrumentId: instrument.id }), { voiceIds: voices.map((v) => v.id) }),
    );
    if (done) this.reload();
    else this.list.reload();
  }

  protected groupIndex(group: Group): number {
    return this.groups().findIndex((g) => g.instrument.id === group.instrument.id);
  }
}
