import { NgIcon } from '@ng-icons/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import { TranslocoPipe } from "@jsverse/transloco";
import {
  apiUrl,
  formBatchCheckResponseSchema,
  issueBatchResponseSchema,
  type FormBatchCheckResponse,
} from "@vm-web/shared";
import { VmButton } from "@vm-web/ui";
import { firstValueFrom } from "rxjs";

import { ActionRunner } from "../../../core/actions/action-runner";
import { ApiClient } from "../../../core/api/api-client";
import { FormDialog } from "../../../shared/ui/form-dialog";

export type OpenFormChoice = "skip" | "replace";

export function formRecipients(
  check: FormBatchCheckResponse,
  choice: OpenFormChoice,
): string[] {
  if (choice === "replace") return check.eligible;
  const open = new Set(check.withOpenForm);
  return check.eligible.filter((id) => !open.has(id));
}

@Component({
  selector: "vm-print-forms-dialog",
  imports: [NgIcon, TranslocoPipe, VmButton, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: "display: contents" },
  templateUrl: "./print-forms-dialog.html",
})
export class PrintFormsDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly memberIds = input.required<readonly string[]>();
  readonly issued = output<void>();

  protected readonly check = signal<FormBatchCheckResponse | null>(null);
  protected readonly failed = signal(false);
  protected readonly choice = signal<OpenFormChoice>("skip");
  protected readonly busy = signal(false);
  protected readonly batch = signal<{ id: string; count: number } | null>(null);
  protected readonly recipients = computed(() => {
    const check = this.check();
    return check ? formRecipients(check, this.choice()) : [];
  });
  protected readonly skipped = computed(
    () => this.memberIds().length - (this.check()?.eligible.length ?? 0),
  );

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => void this.load());
    });
  }

  protected batchUrl(id: string): string {
    return apiUrl("forms", "batchPdf", { batchId: id });
  }

  protected async submit(): Promise<void> {
    const memberIds = this.recipients();
    if (!memberIds.length || this.busy()) return;
    const done = await this.actions.runOnce(
      () =>
        this.api.post(
          apiUrl("forms", "issueBatch"),
          {
            kind: "members",
            memberIds,
            replaceOpen: this.choice() === "replace",
          },
          issueBatchResponseSchema,
        ),
      {
        busy: this.busy,
        success: { key: "members.list.printForms.issued" },
      },
    );
    if (!done) return;
    this.batch.set({ id: done.value.batchId, count: done.value.count });
    this.issued.emit();
  }

  private async load(): Promise<void> {
    this.check.set(null);
    this.failed.set(false);
    this.batch.set(null);
    this.choice.set("skip");
    try {
      this.check.set(
        await firstValueFrom(
          this.api.post(
            apiUrl("forms", "checkBatch"),
            { memberIds: [...this.memberIds()] },
            formBatchCheckResponseSchema,
          ),
        ),
      );
    } catch {
      this.failed.set(true);
    }
  }
}
