import { CdkDrag, CdkDragHandle, CdkDropList, moveItemInArray, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, resource, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  eventDetailsResponseSchema,
  eventScoreCandidatesResponseSchema,
  setlistResponseSchema,
  type SetlistEntry,
  MAX_SETLIST,
} from '@vm-web/shared';
import { firstValueFrom, map, type Observable } from 'rxjs';

import { VmButton, VmCard, VmIconButton } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { PendingChanges } from '../../../core/forms/pending-changes';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { PageProblem } from '../../../shared/ui/page-problem';
import { KeepFocus } from '../../../shared/ui/keep-focus';
import { FormDialog } from '../../../shared/ui/form-dialog';
import { SaveState } from '../../../shared/ui/save-state';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { CollectionDetails, type CollectionDetailsBody } from '../ui/collection-details';
import { ScorePicker, type CandidatePage, type PickedScore } from '../ui/score-picker';
import { moveItem } from '../../../core/util/move-item';
import { usePageName } from '../../../core/layout/page';
import { PrintLauncher } from '../../../core/actions/pending-features';
import { selectOr } from '../../../core/util/resource-value';

type Item = Pick<SetlistEntry, 'scoreId' | 'title' | 'composer'>;

@Component({
  selector: 'vm-library-edit-event-page',
  imports: [CollectionDetails, SaveState, SectionProblem, VmCard, PluralPipe, 
    FormDialog,
    KeepFocus,
    CdkDropList,
    CdkDrag,
    CdkDragHandle,
    RouterLink,
    NgIcon,
    TranslocoPipe,
    VmButton, VmIconButton,
    PageProblem,
    ScorePicker,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './edit-event-page.html',
})
export class EditEventPage {
  private readonly printer = inject(PrintLauncher);
  private readonly pageName = usePageName(() => selectOr(this.details, (v) => v.name, null));
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly pending = inject(PendingChanges);
  private readonly transloco = inject(TranslocoService);

  readonly eventId = input.required<string>();

  protected readonly eventsPath = APP_ROUTES.library.events;
  protected readonly max = MAX_SETLIST;

  protected readonly details = rxResource({
    params: () => this.eventId(),
    stream: ({ params }) => this.api.get(apiUrl('events', 'eventDetails', { eventId: params }), eventDetailsResponseSchema),
  });
  protected readonly ensembleId = computed(() => selectOr(this.details, (v) => v.ensemble.id, undefined));
  protected readonly canEdit = computed(() => this.session.can('event.edit', this.ensembleId()));
  protected readonly canDelete = computed(() => this.session.can('event.delete', this.ensembleId()));

  protected readonly loadedSetlist = resource({
    params: () => this.eventId(),
    loader: ({ params }) => this.fetchSetlist(params),
  });
  protected readonly setlist = autoSave({
    initial: [] as Item[],
    key: (items) => items.map((item) => item.scoreId),
    body: (items: Item[]) => ({ scoreIds: items.map((item) => item.scoreId) }),
    save: (body) => this.api.postVoid(apiUrl('events', 'setSetlist', { eventId: this.eventId() }), body),
  });
  protected readonly items = this.setlist.draft;
  protected readonly canEditSetlist = computed(() => this.canEdit() && this.loadedSetlist.hasValue());
  protected readonly adding = signal(false);
  protected readonly announcement = signal('');

  protected readonly candidates = computed(() => {
    const eventId = this.eventId();
    return (q: string): Observable<CandidatePage> =>
      this.api.get(apiUrl('events', 'scoreCandidates', { eventId }), eventScoreCandidatesResponseSchema, { q }).pipe(
        map((page) => {
          const local = new Set(untracked(this.items).map((i) => i.scoreId));
          return { items: page.items.map((s) => ({ ...s, alreadyContained: s.alreadyContained || local.has(s.id) })) };
        }),
      );
  });

  private dismissUndo: () => void = () => undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dismissUndo());
    effect(() => {
      if (!this.loadedSetlist.hasValue()) return;
      const items = this.loadedSetlist.value();
      untracked(() => this.setlist.load(items));
    });
  }

  protected scoreLink(item: Item): string {
    return appPath(APP_ROUTES.library.score, { scoreId: item.scoreId });
  }

  protected drop(event: CdkDragDrop<Item[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    const next = [...this.items()];
    moveItemInArray(next, event.previousIndex, event.currentIndex);
    this.setlist.set(next, 'now');
    this.announce(next[event.currentIndex], event.currentIndex);
  }

  protected move(index: number, delta: -1 | 1): void {
    const next = moveItem(this.items(), index, delta);
    this.setlist.set(next, 'now');
    this.announce(next[index + delta], index + delta);
  }

  protected removeItem(index: number): void {
    const item = this.items()[index];
    this.setlist.set(
      this.items().filter((_, i) => i !== index),
      'now',
    );
    this.dismissUndo();
    this.dismissUndo = this.actions.notify('library.event.removed', { title: item.title }, () => this.insertAgain(item, index));
  }

  protected readonly add = (picked: PickedScore): boolean => {
    if (this.items().some((i) => i.scoreId === picked.score.id) || this.items().length >= MAX_SETLIST) return false;
    this.setlist.set([...this.items(), { scoreId: picked.score.id, title: picked.score.title, composer: picked.score.composer }], 'now');
    this.announcement.set(this.transloco.translate('library.event.addedAnnounce', { title: picked.score.title, position: this.items().length }));
    return true;
  };

  protected readonly saveDetails = (body: CollectionDetailsBody): Observable<void> => this.api.postVoid(apiUrl('events', 'updateDetails', { eventId: this.eventId() }), body);

  protected readonly setVisibility = (showInMyArea: boolean): Observable<void> => this.api.postVoid(apiUrl('events', 'setVisibility', { eventId: this.eventId() }), { showInMyArea });

  protected async deleteEvent(): Promise<void> {
    const name = selectOr(this.details, (v) => v.name, '');
    const done = await this.confirm.confirmedDelete('library.events.deleteTitle', 'library.events.deleteText', { name }, () => this.api.postVoid(apiUrl('events', 'deleteEvent', { eventId: this.eventId() })), {
      success: { key: 'library.events.deleted', params: { name } },
    });
    if (!done) return;
    this.pending.discard();
    void this.router.navigateByUrl(this.eventsPath);
  }

  private insertAgain(item: Item, index: number): void {
    const items = this.items();
    if (items.some((other) => other.scoreId === item.scoreId) || items.length >= MAX_SETLIST) return;
    this.setlist.set([...items.slice(0, index), item, ...items.slice(index)], 'now');
  }

  private async fetchSetlist(eventId: string): Promise<Item[]> {
    const all: Item[] = [];
    let cursor: string | undefined;
    do {
      const page = await firstValueFrom(this.api.get(apiUrl('events', 'setlist', { eventId }), setlistResponseSchema, { cursor, limit: MAX_SETLIST }));
      all.push(...page.items.map(({ scoreId, title, composer }) => ({ scoreId, title, composer })));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return all;
  }

  private announce(item: Item, index: number): void {
    this.announcement.set(
      this.transloco.translate('library.event.movedAnnounce', { title: item.title, position: index + 1, count: this.items().length }),
    );
  }

  protected print(): void {
    this.printer.open({ preselect: 'none', scope: 'event', id: this.eventId(), title: selectOr(this.details, (v) => v.name, '') });
  }
}
