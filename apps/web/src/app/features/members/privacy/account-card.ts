import { DatePipe, DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked, type OnInit } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import {
  apiUrl,
  APP_QUERY,
  IDP_ACCOUNT_RESULTS,
  idpInviteResponseSchema,
  linkableAccountsResponseSchema,
  memberAccountResponseSchema,
  startIdpAccountResponseSchema,
  type CreateIdpAccountBody,
  type IdpAccountResult,
  type IdpInvite,
  type LinkableAccountsResponse,
  type MemberAccountResponse,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { isApiProblem } from '../../../core/api/api-problem';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { RECORD_FORMS } from './consents-card';

const USERNAME = /^[a-z0-9._-]{2,100}$/;
type State = MemberAccountResponse['state'];

export function accountTone(state: State): 'success' | 'error' | 'warning' | 'neutral' {
  return state === 'active' ? 'success' : state === 'blocked' ? 'error' : state === 'pending' ? 'warning' : 'neutral';
}

@Component({
  selector: 'vm-account-card',
  imports: [TranslocoPipe, DatePipe, NgIcon, VmBadge, VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect, FormDialog, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account-card.html',
})
export class AccountCard implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly document = inject(DOCUMENT);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly memberId = input.required<string>();
  readonly name = input('');

  protected readonly forms = RECORD_FORMS;
  protected readonly tone = accountTone;
  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'account', { memberId: params }), memberAccountResponseSchema),
  });
  private readonly saved = signal<MemberAccountResponse | null>(null);
  protected readonly data = computed(() => this.saved() ?? (this.resource.hasValue() ? this.resource.value() : null));
  protected readonly inviteLink = signal<string | null>(null);

  protected readonly permissionOpen = signal(false);
  protected readonly permissionForm = signal<(typeof RECORD_FORMS)[number]>('paper');
  protected readonly permissionDate = signal('');
  protected readonly permissionGrantedBy = signal('');
  protected readonly permissionError = signal(false);
  protected readonly result = signal<IdpAccountResult | null>(null);

  protected readonly createOpen = signal(false);
  protected readonly username = signal('');
  protected readonly invite = signal<IdpInvite>('email');
  protected readonly usernameValid = computed(() => USERNAME.test(this.username()));
  protected readonly usernamePattern = USERNAME.source.slice(1, -1);

  protected readonly linkOpen = signal(false);
  protected readonly linkable = signal<LinkableAccountsResponse['items']>([]);
  protected readonly linkUserId = signal('');

  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      if (!this.createOpen()) return;
      untracked(() => {
        const data = this.data();
        this.username.set(data?.proposal.username ?? '');
        this.invite.set(data?.idp.invites[0] ?? 'link');
      });
    });
  }

  ngOnInit(): void {
    void this.showResult();
  }

  private async showResult(): Promise<void> {
    const result = IDP_ACCOUNT_RESULTS.find((r) => r === this.route.snapshot.queryParamMap.get(APP_QUERY.account));
    if (!result) return;
    this.result.set(result);
    await this.router.navigate([], { relativeTo: this.route, queryParams: { [APP_QUERY.account]: null }, queryParamsHandling: 'merge', replaceUrl: true });
    if (result !== 'created' && result !== 'invite-failed') return;
    const invite = await this.actions.run(() => firstValueFrom(this.api.post(apiUrl('members', 'takeIdpInvite', { memberId: this.memberId() }), {}, idpInviteResponseSchema)));
    this.inviteLink.set(invite?.value.inviteLink ?? null);
  }

  protected openPermission(): void {
    this.permissionForm.set('paper');
    this.permissionDate.set(new Date().toISOString().slice(0, 10));
    this.permissionOpen.set(true);
  }

  protected savePermission(): void {
    if (!this.permissionDate() || this.busy()) return;
    const body = { form: this.permissionForm(), decidedOn: this.permissionDate(), grantedBy: this.permissionGrantedBy().trim() || null };
    this.permissionError.set(false);
    void runDialogSave({ busy: this.busy, open: this.permissionOpen }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'confirmAccountPermission', { memberId: this.memberId() }), body, memberAccountResponseSchema), {
        success: { key: 'members.account.permissionSaved' },
        onProblem: (problem) => {
          if (!isApiProblem(problem) || !problem.errors.some((e) => e.path === '/body/grantedBy')) return false;
          this.permissionError.set(true);
          return true;
        },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }

  protected create(): void {
    if (!this.usernameValid() || this.busy()) return;
    const body = { username: this.username(), invite: this.invite() };
    this.result.set(null);
    void runDialogSave({ busy: this.busy, open: this.createOpen }, () => (this.data()?.idp.managed ? this.continueAtIdentityServer(body) : this.markInvited(body)));
  }

  private async continueAtIdentityServer(body: CreateIdpAccountBody): Promise<boolean> {
    const started = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'startIdpAccount', { memberId: this.memberId() }), body, startIdpAccountResponseSchema));
    if (started) this.document.location.assign(started.value.redirect);
    return !!started;
  }

  private async markInvited(body: CreateIdpAccountBody): Promise<boolean> {
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'createIdpAccount', { memberId: this.memberId() }), body, memberAccountResponseSchema), {
      success: { key: 'members.account.marked' },
    });
    if (done) this.saved.set(done.value);
    return !!done;
  }

  protected async openLink(): Promise<void> {
    const done = await this.actions.run(() => firstValueFrom(this.api.get(apiUrl('members', 'linkableAccounts', { memberId: this.memberId() }), linkableAccountsResponseSchema)));
    if (!done) return;
    this.linkable.set(done.value.items);
    this.linkUserId.set(done.value.items[0]?.id ?? '');
    this.linkOpen.set(true);
  }

  protected link(): void {
    if (!this.linkUserId() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.linkOpen }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'linkAccount', { memberId: this.memberId() }), { userId: this.linkUserId() }, memberAccountResponseSchema), {
        success: { key: 'members.account.linked' },
      });
      if (done) this.saved.set(done.value);
      return !!done;
    });
  }

  protected async unlink(): Promise<void> {
    if (!(await this.confirm.confirm('members.account.unlinkTitle', 'members.account.unlinkText', { name: this.name() }, 'members.account.unlink'))) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'unlinkAccount', { memberId: this.memberId() }), {}, memberAccountResponseSchema), {
      success: { key: 'members.account.unlinked' },
    });
    if (done) {
      this.saved.set(done.value);
      this.inviteLink.set(null);
    }
  }

  protected async lock(): Promise<void> {
    if (!(await this.confirm.confirm('members.account.lockTitle', 'members.account.lockText', { name: this.name() }, 'members.account.lock'))) return;
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'lockAccount', { memberId: this.memberId() }), {}, memberAccountResponseSchema), {
      success: { key: 'members.account.locked' },
    });
    if (done) this.saved.set(done.value);
  }

  protected async copy(value: string | null): Promise<void> {
    if (!value) return;
    await navigator.clipboard?.writeText(value);
    this.actions.notify('members.account.copied');
  }
}
