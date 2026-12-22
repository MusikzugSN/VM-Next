import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { PluralPipe } from '../../core/i18n/plural.pipe';
import { NgIcon } from '@ng-icons/core';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  createdResponseSchema,
  myScoreOverviewResponseSchema,
  myTagsResponseSchema,
  type MemberSheet,
} from '@vm-web/shared';

import { VmButton, VmCard, VmMenuImports, VmSheetImports } from '@vm-web/ui';

import { PrintLauncher, UploadLauncher } from '../../core/actions/pending-features';
import { ApiClient } from '../../core/api/api-client';
import { ApiProblem, isApiProblem } from '../../core/api/api-problem';
import { ActionRunner } from '../../core/actions/action-runner';
import { sheetPdfUrl } from '../../core/api/urls';
import { SessionStore } from '../../core/auth/session.store';
import { ViewportService } from '../../core/layout/viewport';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { PdfViewer } from '../../shared/ui/pdf-viewer';
import { StatusBadge } from '../../shared/ui/status-badge';
import { PageProblem } from '../../shared/ui/page-problem';
import { NameDialog } from '../../shared/ui/name-dialog';
import { usePageName, usePageParents } from '../../core/layout/page';
import { valueOr } from '../../core/util/resource-value';

const ORIGIN_PROBLEMS = {
  folder: { error: new ApiProblem(404, 'folder-not-found'), titleKey: 'pages.notFound.titles.folder', openKey: 'me.score.openWithoutFolder', list: { path: APP_ROUTES.me.folders, key: 'nav.me.folders' } },
  event: { error: new ApiProblem(404, 'event-not-found'), titleKey: 'pages.notFound.titles.event', openKey: 'me.score.openWithoutEvent', list: { path: APP_ROUTES.me.events, key: 'nav.me.events' } },
} as const;

@Component({
  selector: 'vm-me-score-page',
  imports: [VmCard, PluralPipe, 
    NgTemplateOutlet,
    RouterLink,
    NgIcon,
    TranslocoPipe,
    VmButton,
    VmMenuImports,
    VmSheetImports,
    PdfViewer,
    StatusBadge,
    PageProblem,
    NameDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './score-page.html',
})
export class ScorePage {
  private readonly pageName = usePageName(() => this.score()?.title);
  private readonly api = inject(ApiClient);
  private readonly voices = inject(VoiceContextStore);
  private readonly session = inject(SessionStore);
  private readonly uploads = inject(UploadLauncher);
  private readonly printer = inject(PrintLauncher);
  private readonly actions = inject(ActionRunner);
  protected readonly viewport = inject(ViewportService);

  readonly scoreId = input.required<string>();
  readonly folderId = input<string>();
  readonly eventId = input<string>();

  protected readonly detailsOpen = signal(false);
  protected readonly creatingTag = signal(false);
  protected readonly canUpload = computed(() => this.session.can('sheet.upload'));

  protected readonly overview = rxResource({
    params: () => ({ scoreId: this.scoreId(), folderId: this.folderId(), eventId: this.eventId(), voiceId: this.voices.overrideIds() }),
    stream: ({ params }) =>
      this.api.get(apiUrl('me', 'scoreOverview', { scoreId: params.scoreId }), myScoreOverviewResponseSchema, {
        voiceId: params.voiceId,
        folderId: params.folderId,
        eventId: params.eventId,
      }),
  });
  protected readonly originProblem = computed(() => {
    const error = this.overview.error();
    if (!isApiProblem(error)) return null;
    const invalid = error.fieldErrors('/query');
    if (error.code === 'folder-not-found' || 'folderId' in invalid) return ORIGIN_PROBLEMS.folder;
    if (error.code === 'event-not-found' || 'eventId' in invalid) return ORIGIN_PROBLEMS.event;
    return null;
  });
  protected readonly scorePath = computed(() => appPath(APP_ROUTES.me.score, { scoreId: this.scoreId() }));
  protected readonly myTags = rxResource({ stream: () => this.api.get(apiUrl('me', 'tags'), myTagsResponseSchema) });

  protected readonly score = computed(() => valueOr(this.overview, null));
  protected readonly sheet = linkedSignal<MemberSheet | null>(() => this.score()?.sheets[0] ?? null);
  protected readonly previewUrl = computed(() => {
    const sheet = this.sheet();
    return sheet ? sheetPdfUrl(sheet.sheetId, { folderId: this.folderId(), inline: true }) : null;
  });
  protected readonly downloadUrl = computed(() => {
    const sheet = this.sheet();
    return sheet ? sheetPdfUrl(sheet.sheetId, { folderId: this.folderId() }) : null;
  });
  protected readonly back = computed(() => {
    const folderId = this.folderId();
    const eventId = this.eventId();
    const name = this.score()?.context?.name;
    if (folderId) return { path: appPath(APP_ROUTES.me.folder, { folderId }), labelKey: 'terms.folder', name };
    if (eventId) return { path: appPath(APP_ROUTES.me.event, { eventId }), labelKey: 'terms.event', name };
    return { path: APP_ROUTES.me.root, labelKey: 'nav.me.start', name };
  });
  private readonly pageParents = usePageParents(() => {
    const context = this.score()?.context;
    return context ? [ORIGIN_PROBLEMS[context.kind].list, { name: context.name, path: this.back().path }] : null;
  });
  protected readonly addableTags = computed(() => {
    const score = this.score();
    if (!score || !this.myTags.hasValue()) return [];
    const assigned = new Set(score.personalTags.map((tag) => tag.id));
    return this.myTags.value().personalTags.filter((tag) => !assigned.has(tag.id));
  });

  protected print(): void {
    const sheet = this.sheet();
    if (sheet) this.printer.open({ scope: 'score', id: this.scoreId(), title: this.score()?.title ?? '', voiceIds: [sheet.substituteFor?.id ?? sheet.voice.id] });
  }

  protected upload(voiceId?: string): void {
    this.uploads.open({ scoreId: this.scoreId(), scoreTitle: this.score()?.title, voiceId });
  }

  protected async addTag(tagId: string): Promise<void> {
    await this.actions.runOnce(() => this.api.postVoid(apiUrl('me', 'addPersonalTag', { scoreId: this.scoreId() }), { tagId }));
    this.overview.reload();
  }

  protected async removeTag(tagId: string): Promise<void> {
    await this.actions.runOnce(() =>
      this.api.postVoid(apiUrl('me', 'removePersonalTag', { scoreId: this.scoreId() }), { tagId }),
    );
    this.overview.reload();
  }

  protected readonly createTag = async (name: string): Promise<boolean> => {
    const created = await this.actions.runOnce(() =>
      this.api.post(apiUrl('me', 'createPersonalTag'), { name }, createdResponseSchema),
    );
    if (!created) return false;
    this.myTags.reload();
    await this.addTag(created.value.id);
    return true;
  };
}
