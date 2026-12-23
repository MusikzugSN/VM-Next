import { ChangeDetectionStrategy, Component, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, CLAIM_REASON_MAX, type ClaimDetailsResponse } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmTextarea } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-reject-claim-dialog',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmTextarea, FormDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './reject-dialog.html',
})
export class RejectClaimDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly claim = input.required<ClaimDetailsResponse>();
  readonly rejected = output<void>();

  protected readonly reasonMax = CLAIM_REASON_MAX;
  protected readonly reason = signal('');
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reason.set(''));
    });
  }

  protected submit(): void {
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'rejectClaim', { claimId: this.claim().id }), { reason: this.reason().trim() }), {
        success: { key: 'accounting.claims.rejectDone' },
      });
      if (done) this.rejected.emit();
      return !!done;
    });
  }
}
