import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  ensembleDetailsResponseSchema,
  ensembleMembersResponseSchema,
  ensembleOptionsResponseSchema,
} from '@vm-web/shared';
import { of } from 'rxjs';

import { VmCard, VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { SessionStore } from '../../../core/auth/session.store';
import { initials } from '../../../core/branding/branding.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { debounced } from '../../../core/util/debounced';
import { ListState } from '../../../shared/ui/list-state';
import { NameDialog } from '../../../shared/ui/name-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';
import { SearchField } from '../../../shared/ui/search-field';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';
import { usePageName } from '../../../core/layout/page';
import { LineupEditor } from '../../print-setup/lineup-editor';
import { PrintRulesEditor } from '../../print-setup/print-rules-editor';
import { valueOr } from '../../../core/util/resource-value';

type EnsembleTab = 'details' | 'lineup' | 'members' | 'print';
const TABS: readonly EnsembleTab[] = ['details', 'lineup', 'members', 'print'];

@Component({
  selector: 'vm-system-ensemble-page',
  imports: [VmCard, VmField, VmFieldLabel, TreeLabelPipe, DatePipe, RouterLink, NgIcon, TranslocoPipe, PluralPipe, VmSelect, ListState, NameDialog, PageProblem, SearchField, PrintRulesEditor, LineupEditor],
  viewProviders: [provideIcons({ lucideChevronLeft })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ensemble-page.html',
})
export class EnsemblePage {
  private readonly pageName = usePageName(() => this.ensemble()?.name);
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);

  readonly ensembleId = input.required<string>();
  readonly tab = input<string>();

  protected readonly listPath = APP_ROUTES.system.ensembles;
  protected readonly canEdit = computed(() => this.session.can('ensemble.edit'));
  protected readonly canEditPrint = computed(() => this.canEdit() || this.session.can('ensemble.print-setup', this.ensembleId()));
  protected readonly canSeeUsers = computed(() => this.session.can('user.view'));
  private readonly canView = computed(() => this.session.can('ensemble.view'));
  protected readonly current = computed<EnsembleTab>(() => {
    if (!this.canView()) return 'members';
    return TABS.includes(this.tab() as EnsembleTab) ? (this.tab() as EnsembleTab) : 'details';
  });
  private readonly allTabs: { id: EnsembleTab; labelKey: string }[] = [
    { id: 'details', labelKey: 'system.ensemble.tabDetails' },
    { id: 'lineup', labelKey: 'system.ensemble.tabLineup' },
    { id: 'members', labelKey: 'system.ensemble.tabMembers' },
    { id: 'print', labelKey: 'system.ensemble.tabPrint' },
  ];
  protected readonly tabs = computed(() => this.allTabs.filter((t) => this.canView() || t.id === 'members'));

  protected readonly details = rxResource({
    params: () => this.ensembleId(),
    stream: ({ params }) => this.api.get(apiUrl('system', 'ensembleDetails', { ensembleId: params }), ensembleDetailsResponseSchema),
  });
  protected readonly ensemble = computed(() => valueOr(this.details, null));
  protected readonly selfPath = computed(() => appPath(APP_ROUTES.system.ensemble, { ensembleId: this.ensembleId() }));

  protected readonly renaming = signal(false);
  private readonly options = rxResource({
    params: () => this.canView() || undefined,
    stream: () => this.api.get(apiUrl('system', 'ensembleOptions'), ensembleOptionsResponseSchema),
  });
  protected readonly parents = computed(() => (this.options.hasValue() ? this.options.value().items.filter((e) => e.id !== this.ensembleId()) : []));
  protected readonly parentName = computed(() => {
    const parentId = this.ensemble()?.parentId;
    return (this.options.hasValue() ? this.options.value().items.find((e) => e.id === parentId)?.name : undefined) ?? '–';
  });

  protected readonly memberSearch = signal('');
  private readonly memberQuery = debounced(this.memberSearch);
  protected readonly members = cursorList({
    params: () => (this.current() === 'members' ? { id: this.ensembleId(), q: this.memberQuery().trim() || undefined } : null),
    fetch: (p, cursor) =>
      p ? this.api.get(apiUrl('system', 'ensembleMembers', { ensembleId: p.id }), ensembleMembersResponseSchema, { q: p.q, cursor }) : of({ items: [], nextCursor: null }),
  });

  protected userLink(userId: string): string {
    return appPath(APP_ROUTES.system.user, { userId });
  }

  protected readonly initialsOf = initials;

  protected readonly rename = async (name: string): Promise<boolean> => {
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'renameEnsemble', { ensembleId: this.ensembleId() }), { name }), {
      success: { key: 'system.ensemble.renamed', params: { name } },
    });
    if (done) this.changed();
    return !!done;
  };

  protected async setParent(parentId: string): Promise<void> {
    if (!parentId || parentId === this.ensemble()?.parentId) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'moveEnsemble', { ensembleId: this.ensembleId() }), { parentId }), {
      success: { key: 'system.ensemble.moved' },
    });
    this.details.reload();
    if (done) void this.session.reload();
  }

  private changed(): void {
    this.details.reload();
    this.options.reload();
    void this.session.reload();
  }
}
