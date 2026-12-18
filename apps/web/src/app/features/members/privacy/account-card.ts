import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCopy, lucideExternalLink } from '@ng-icons/lucide';
import {
  apiUrl,
  createIdpAccountResponseSchema,
  linkableAccountsResponseSchema,
  memberAccountResponseSchema,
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
import { PageProblem } from '../../../shared/ui/page-problem';
import { RECORD_FORMS } from './consents-card';

const USERNAME = /^[a-z0-9._-]{2,100}$/;
type State = MemberAccountResponse['state'];

export function accountTone(state: State): 'success' | 'error' | 'warning' | 'neutral' {
  return state === 'active' ? 'success' : state === 'blocked' ? 'error' : state === 'pending' ? 'warning' : 'neutral';
}

@Component({
  selector: 'vm-account-card',
  imports: [TranslocoPipe, DatePipe, NgIcon, VmBadge, VmButton, VmCard, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmInput, VmSelect, FormDialog, PageProblem],
  viewProviders: [provideIcons({ lucideCopy, lucideExternalLink })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account-card.html',
})
export class AccountCard {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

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
  protected readonly inviteFailed = signal(false);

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
    void runDialogSave({ busy: this.busy, open: this.createOpen }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'createIdpAccount', { memberId: this.memberId() }), body, createIdpAccountResponseSchema), {
        success: { key: this.data()?.idp.managed ? 'members.account.created' : 'members.account.marked' },
      });
      if (done) {
        this.saved.set(done.value.account);
        this.inviteLink.set(done.value.inviteLink);
        this.inviteFailed.set(!done.value.inviteSent);
      }
      return !!done;
    });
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
