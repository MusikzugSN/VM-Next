import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCar, lucideFileQuestionMark, lucideReceiptText } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, appPath, claimDetailsResponseSchema, type ClaimDetailsResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmDialogImports, VmIconButton } from '@vm-web/ui';

import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { usePageName } from '../../../core/layout/page';
import { valueOr } from '../../../core/util/resource-value';
import { BackLink } from '../../../shared/ui/back-link';
import { PageProblem } from '../../../shared/ui/page-problem';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { accountingOptions } from '../ui/accounting-options';
import { EuroPipe } from '../ui/euro.pipe';
import { ReceiptPreview } from '../ui/receipt-preview';
import { ApproveDialog } from './approve-dialog';
import { ClaimCertificates } from './claim-certificates';
import { ibanText } from './claim-draft';
import { ClaimStatusBadge } from './claim-status-badge';
import { RejectClaimDialog } from './reject-dialog';

type ClaimItem = ClaimDetailsResponse['items'][number];

@Component({
  selector: 'vm-claim-page',
  imports: [DatePipe, RouterLink, TranslocoPipe, NgIcon, VmBadge, VmButton, VmCard, VmDialogImports, VmIconButton, BackLink, PageProblem, SectionProblem, EuroPipe, ReceiptPreview, ApproveDialog, ClaimCertificates, ClaimStatusBadge, RejectClaimDialog],
  viewProviders: [provideIcons({ lucideCar, lucideFileQuestionMark, lucideReceiptText })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './claim-page.html',
})
export class ClaimPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly counts = inject(AccountingCountStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  readonly claimId = input.required<string>();
  readonly listPath = input<string>(APP_ROUTES.me.claims);

  protected readonly details = rxResource({
    params: () => this.claimId(),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'claimDetails', { claimId: params }), claimDetailsResponseSchema),
  });
  protected readonly claim = computed(() => valueOr(this.details, null));
  protected readonly canDecide = computed(() => this.claim()?.canDecide === true);
  protected readonly options = accountingOptions(this.canDecide);
  protected readonly iban = computed(() => ibanText(this.claim()?.iban ?? ''));
  protected readonly entryPath = computed(() => {
    const entryId = this.claim()?.entryId;
    return entryId ? appPath(APP_ROUTES.accounting.entry, { entryId }) : null;
  });
  protected readonly nextStep = computed(() => {
    const claim = this.claim();
    if (!claim) return null;
    if (claim.status === 'approved' && claim.canWithdrawDecision) return claim.waived ? 'accounting.claims.next.postDonation' : 'accounting.claims.next.pay';
    if (claim.status === 'submitted' && claim.isOwn && this.session.can('accounting.book', claim.ensemble.id)) return 'accounting.claims.next.otherPerson';
    if (!claim.isOwn || claim.status === 'rejected' || (claim.status === 'donated' && claim.certificates.some((certificate) => certificate.valid))) return null;
    return `accounting.claims.next.${claim.status}`;
  });
  protected readonly approving = signal(false);
  protected readonly rejecting = signal(false);
  protected readonly previewing = signal(false);
  protected readonly shown = signal<ClaimItem['receipt']>(null);
  protected readonly busy = signal(false);

  constructor() {
    usePageName(() => this.claim()?.title);
  }

  protected view(receipt: ClaimItem['receipt']): void {
    this.shown.set(receipt);
    this.previewing.set(true);
  }

  protected async copyIban(): Promise<void> {
    await this.actions.run(() => navigator.clipboard.writeText(this.claim()?.iban ?? ''), { success: { key: 'accounting.claims.iban.copied' } });
  }

  protected async remove(claim: ClaimDetailsResponse): Promise<void> {
    const words = claim.status === 'rejected' ? 'delete' : 'withdraw';
    const okKey = claim.status === 'rejected' ? 'common.actions.delete' : 'common.actions.withdraw';
    if (!(await this.confirm.confirm(`accounting.claims.${words}Title`, `accounting.claims.${words}Text`, {}, okKey))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'deleteClaim', { claimId: claim.id })), { busy: this.busy, success: { key: `accounting.claims.${words}Done` } });
    if (!done) return;
    this.counts.refresh();
    void this.router.navigateByUrl(this.listPath());
  }

  protected async withdrawDecision(claim: ClaimDetailsResponse): Promise<void> {
    if (!(await this.confirm.confirm('accounting.claims.undoTitle', 'accounting.claims.undoText', {}, 'common.actions.withdraw'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('accounting', 'withdrawClaimDecision', { claimId: claim.id })), { busy: this.busy, success: { key: 'accounting.claims.undoDone' } });
    if (done) this.reload();
  }

  protected reload(): void {
    this.counts.refresh();
    this.details.reload();
  }
}
