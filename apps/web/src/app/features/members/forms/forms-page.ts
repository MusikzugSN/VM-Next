import { DatePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { rxResource } from "@angular/core/rxjs-interop";
import { Router, RouterLink } from "@angular/router";
import { TranslocoPipe } from "@jsverse/transloco";
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  formsOverviewResponseSchema,
  normalizeFormCode,
} from "@vm-web/shared";
import {
  VmBadge,
  VmButton,
  VmCard,
  VmField,
  VmFieldLabel,
  VmInput,
  VmTable,
} from "@vm-web/ui";

import { ApiClient } from "../../../core/api/api-client";
import { SectionProblem } from '../../../shared/ui/section-problem';
import { barcodeDetector, CodeScanner } from "./code-scanner";
import { QuickEntryDialog } from "./quick-entry-dialog";
import { BackLink } from '../../../shared/ui/back-link';

@Component({
  selector: "vm-forms-page",
  imports: [
    BackLink,
    TranslocoPipe,
    DatePipe,
    RouterLink,
    VmBadge,
    VmButton,
    VmCard,
    VmField,
    VmFieldLabel,
    VmInput,
    VmTable,
    SectionProblem,
    QuickEntryDialog,
    CodeScanner,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./forms-page.html",
})
export class FormsPage {
  protected readonly tasksPath = APP_ROUTES.members.tasks;
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  readonly code = input<string>();

  protected readonly canScan = barcodeDetector() !== null;
  protected readonly overview = rxResource({
    stream: () =>
      this.api.get(apiUrl("forms", "overview"), formsOverviewResponseSchema),
  });
  protected readonly typed = signal("");
  protected readonly typedValid = computed(
    () => normalizeFormCode(this.typed()) !== null,
  );
  protected readonly entryCode = signal<string | null>(null);
  protected readonly entryOpen = signal(false);
  protected readonly scanning = signal(false);
  protected readonly lastBatch = signal<{ id: string; count: number } | null>(
    null,
  );
  protected readonly noticeUrl = apiUrl("forms", "privacyNotice");
  protected readonly applicationUrl = apiUrl("forms", "blankApplication");

  constructor() {
    effect(() => {
      const code = this.code();
      if (code) untracked(() => this.openEntry(code));
    });
  }

  protected batchUrl(id: string): string {
    return apiUrl("forms", "batchPdf", { batchId: id });
  }

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected percent(returned: number, count: number): number {
    return count ? Math.round((returned / count) * 100) : 0;
  }

  protected openTyped(): void {
    const code = normalizeFormCode(this.typed());
    if (code) this.openEntry(code);
  }

  protected openEntry(code: string): void {
    this.entryCode.set(code);
    this.entryOpen.set(true);
    if (this.code())
      void this.router.navigate([], {
        queryParams: { code: null },
        replaceUrl: true,
      });
  }

  protected entrySaved(event: { next: boolean }): void {
    this.typed.set("");
    this.overview.reload();
    if (event.next && this.canScan) this.scanning.set(true);
  }

  protected reissued(batchId: string): void {
    this.lastBatch.set({ id: batchId, count: 1 });
    this.overview.reload();
  }
}
