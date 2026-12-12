import { DatePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";
import { RouterLink } from "@angular/router";
import { TranslocoPipe } from "@jsverse/transloco";
import { NgIcon, provideIcons } from "@ng-icons/core";
import {
  lucideFileSpreadsheet,
  lucidePlus,
  lucidePrinter,
} from "@ng-icons/lucide";
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  MEMBER_FILTER_HINTS,
  memberFilterOptionsResponseSchema,
  memberListIdsResponseSchema,
  memberListResponseSchema,
  type MemberFilterHint,
  type MemberRow,
} from "@vm-web/shared";
import {
  VmBadge,
  VmButton,
  VmCard,
  VmCheckbox,
  VmField,
  VmFieldLabel,
  VmSelect,
  VmTable,
} from "@vm-web/ui";
import { firstValueFrom } from "rxjs";

import { ApiClient } from "../../../core/api/api-client";
import { cursorList } from "../../../core/api/cursor-list";
import { SessionStore } from "../../../core/auth/session.store";
import { ViewportService } from "../../../core/layout/viewport";
import { debounced } from "../../../core/util/debounced";
import { toggleSetItem } from "../../../core/util/sets";
import { ListState } from "../../../shared/ui/list-state";
import { SearchField } from "../../../shared/ui/search-field";
import { SelectionBar } from "../../../shared/ui/selection-bar";
import { TreeLabelPipe } from "../../../shared/ui/tree-label.pipe";
import { PrintFormsDialog } from "./print-forms-dialog";

export const SHOW_ALL_STATUSES = "all";

@Component({
  selector: "vm-members-page",
  imports: [
    RouterLink,
    TranslocoPipe,
    NgIcon,
    DatePipe,
    VmBadge,
    VmButton,
    VmCard,
    VmField,
    VmFieldLabel,
    VmCheckbox,
    VmSelect,
    VmTable,
    ListState,
    SearchField,
    TreeLabelPipe,
    SelectionBar,
    PrintFormsDialog,
  ],
  viewProviders: [
    provideIcons({ lucidePlus, lucideFileSpreadsheet, lucidePrinter }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./members-page.html",
})
export class MembersPage {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);
  protected readonly viewport = inject(ViewportService);

  protected readonly createPath = APP_ROUTES.members.create;
  protected readonly importPath = APP_ROUTES.members.import;
  protected readonly canCreate = computed(() =>
    this.session.can("member.create"),
  );
  protected readonly canWrite = computed(() =>
    this.session.can("member.write"),
  );
  protected readonly showAll = SHOW_ALL_STATUSES;

  protected readonly search = signal("");
  private readonly query = debounced(this.search);
  protected readonly ensembleId = signal("");
  protected readonly statusFilter = signal("");
  protected readonly modelFilter = signal("");
  protected readonly hintFilter = signal<MemberFilterHint | "">("");
  protected readonly hints = MEMBER_FILTER_HINTS;
  protected readonly sort = signal<"name" | "number">("name");

  protected readonly options = rxResource({
    stream: () =>
      this.api.get(
        apiUrl("members", "filterOptions"),
        memberFilterOptionsResponseSchema,
      ),
  });

  private readonly params = computed(() => {
    const statusFilter = this.statusFilter();
    return {
      q: this.query().trim() || undefined,
      ensembleId: this.ensembleId() || undefined,
      status:
        statusFilter && statusFilter !== SHOW_ALL_STATUSES
          ? statusFilter
          : undefined,
      showExited: statusFilter === SHOW_ALL_STATUSES ? "true" : undefined,
      modelId: this.modelFilter() || undefined,
      hint: this.hintFilter() || undefined,
      sort: this.sort(),
    };
  });

  protected readonly list = cursorList({
    params: () => this.params(),
    fetch: (p, cursor) =>
      this.api.get(apiUrl("members", "list"), memberListResponseSchema, {
        ...p,
        cursor,
      }),
  });

  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly emptySelection: ReadonlySet<string> = new Set();
  protected readonly selectedIds = computed(() => [...this.selected()]);
  protected readonly allSelected = computed(() => {
    const items = this.list.items();
    return (
      items.length > 0 && items.every((row) => this.selected().has(row.id))
    );
  });
  protected readonly matches = signal<{
    total: number;
    limited: boolean;
  } | null>(null);
  protected readonly selectingMatches = signal(false);
  protected readonly printOpen = signal(false);

  protected readonly filtered = computed(
    () =>
      !!(
        this.query() ||
        this.ensembleId() ||
        this.statusFilter() ||
        this.modelFilter() ||
        this.hintFilter()
      ),
  );

  protected link(row: MemberRow): string {
    return appPath(APP_ROUTES.members.member, { memberId: row.id });
  }

  protected toggle(id: string): void {
    this.selected.update((current) => toggleSetItem(current, id));
    this.matches.set(null);
  }

  protected toggleAll(): void {
    this.selected.set(
      this.allSelected()
        ? new Set()
        : new Set(this.list.items().map((row) => row.id)),
    );
    this.matches.set(null);
  }

  protected clearSelection(): void {
    this.selected.set(this.emptySelection);
    this.matches.set(null);
  }

  protected async selectAllMatches(): Promise<void> {
    if (this.selectingMatches()) return;
    this.selectingMatches.set(true);
    try {
      const result = await firstValueFrom(
        this.api.get(
          apiUrl("members", "listIds"),
          memberListIdsResponseSchema,
          this.params(),
        ),
      );
      this.selected.set(new Set(result.ids));
      this.matches.set({
        total: result.total,
        limited: result.total > result.ids.length,
      });
    } finally {
      this.selectingMatches.set(false);
    }
  }

  protected resetFilters(): void {
    this.search.set("");
    this.ensembleId.set("");
    this.statusFilter.set("");
    this.modelFilter.set("");
    this.hintFilter.set("");
  }
}
