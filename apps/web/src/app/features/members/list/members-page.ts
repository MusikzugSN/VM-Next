import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideFileSpreadsheet, lucidePlus } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, appPath, MEMBER_HINTS, memberFilterOptionsResponseSchema, memberListResponseSchema, type MemberHint, type MemberRow } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmSelect, VmTable } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { SessionStore } from '../../../core/auth/session.store';
import { ViewportService } from '../../../core/layout/viewport';
import { debounced } from '../../../core/util/debounced';
import { ListState } from '../../../shared/ui/list-state';
import { SearchField } from '../../../shared/ui/search-field';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';

export const SHOW_ALL_STATUSES = 'all';

@Component({
  selector: 'vm-members-page',
  imports: [RouterLink, TranslocoPipe, NgIcon, DatePipe, VmBadge, VmButton, VmCard, VmField, VmFieldLabel, VmSelect, VmTable, ListState, SearchField, TreeLabelPipe],
  viewProviders: [provideIcons({ lucidePlus, lucideFileSpreadsheet })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './members-page.html',
})
export class MembersPage {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);
  protected readonly viewport = inject(ViewportService);

  protected readonly createPath = APP_ROUTES.members.create;
  protected readonly importPath = APP_ROUTES.members.import;
  protected readonly canCreate = computed(() => this.session.can('member.write'));
  protected readonly showAll = SHOW_ALL_STATUSES;

  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly ensembleId = signal('');
  protected readonly statusFilter = signal('');
  protected readonly modelFilter = signal('');
  protected readonly hintFilter = signal<MemberHint | ''>('');
  protected readonly hints = MEMBER_HINTS;
  protected readonly sort = signal<'name' | 'number'>('name');

  protected readonly options = rxResource({
    stream: () => this.api.get(apiUrl('members', 'filterOptions'), memberFilterOptionsResponseSchema),
  });

  protected readonly list = cursorList({
    params: () => {
      const statusFilter = this.statusFilter();
      return {
        q: this.query().trim() || undefined,
        ensembleId: this.ensembleId() || undefined,
        status: statusFilter && statusFilter !== SHOW_ALL_STATUSES ? statusFilter : undefined,
        showExited: statusFilter === SHOW_ALL_STATUSES ? 'true' : undefined,
        modelId: this.modelFilter() || undefined,
        hint: this.hintFilter() || undefined,
        sort: this.sort(),
      };
    },
    fetch: (p, cursor) => this.api.get(apiUrl('members', 'list'), memberListResponseSchema, { ...p, cursor }),
  });

  protected readonly filtered = computed(() => !!(this.query() || this.ensembleId() || this.statusFilter() || this.modelFilter() || this.hintFilter()));

  protected link(row: MemberRow): string {
    return appPath(APP_ROUTES.members.member, { memberId: row.id });
  }

  protected resetFilters(): void {
    this.search.set('');
    this.ensembleId.set('');
    this.statusFilter.set('');
    this.modelFilter.set('');
    this.hintFilter.set('');
  }
}
