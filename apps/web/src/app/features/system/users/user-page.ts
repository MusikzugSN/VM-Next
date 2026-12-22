import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { MAX_PROFILE_VOICES, APP_ROUTES, apiUrl, userAssignmentOptionsResponseSchema, userDetailsResponseSchema } from '@vm-web/shared';

import { VmButton, VmCard, VmChip, VmField, VmFieldLabel, VmIconButton, VmSelect, VmSwitch } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { autoSave } from '../../../core/forms/auto-save';
import { PendingChanges } from '../../../core/forms/pending-changes';
import { SaveState } from '../../../shared/ui/save-state';
import { SessionStore } from '../../../core/auth/session.store';
import { initials } from '../../../core/branding/branding.store';
import { VoiceContextStore } from '../../../core/voices/voice-context.store';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';
import { UserStatusBadge } from '../ui/user-status-badge';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';
import { usePageName } from '../../../core/layout/page';
import { toggleSetItem } from '../../../core/util/sets';
import { selectOr, valueOr } from '../../../core/util/resource-value';

@Component({
  selector: 'vm-system-user-page',
  imports: [SaveState, VmSwitch, VmCard, VmField, VmFieldLabel, TreeLabelPipe, DatePipe, RouterLink, NgIcon, TranslocoPipe, VmButton, VmIconButton, VmSelect, PageProblem, UserStatusBadge, FormDialog, VmChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-page.html',
})
export class UserPage {
  private readonly pageName = usePageName(() => this.user()?.name);
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly pending = inject(PendingChanges);
  protected readonly voices = inject(VoiceContextStore);

  readonly userId = input.required<string>();

  protected readonly usersPath = APP_ROUTES.system.users;
  protected readonly canEdit = computed(() => this.session.can('user.edit'));
  protected readonly canDelete = computed(() => this.session.can('user.delete'));
  protected readonly isSelf = computed(() => this.session.user()?.id === this.userId());

  protected readonly details = rxResource({
    params: () => this.userId(),
    stream: ({ params }) => this.api.get(apiUrl('system', 'userDetails', { userId: params }), userDetailsResponseSchema),
  });
  protected readonly options = rxResource({
    stream: () => this.api.get(apiUrl('system', 'userAssignmentOptions'), userAssignmentOptionsResponseSchema),
  });
  protected readonly user = computed(() => valueOr(this.details, null));
  protected readonly freeEnsembles = computed(() => {
    const taken = new Set(this.user()?.memberships.map((m) => m.ensemble.id) ?? []);
    return (selectOr(this.options, (v) => v.ensembles, [])).filter((e) => !taken.has(e.id));
  });

  protected readonly newEnsembleId = signal('');
  protected readonly newRoleId = signal('');
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly voiceForm = autoSave({
    initial: new Set<string>() as ReadonlySet<string>,
    key: (ids) => [...ids].sort(),
    body: (ids: ReadonlySet<string>) => ({ voiceIds: [...ids].sort() }),
    save: (body) => this.api.postVoid(apiUrl('system', 'setUserVoices', { userId: this.userId() }), body),
    saved: () => this.details.reload(),
  });
  protected readonly selectedVoices = this.voiceForm.draft;

  constructor() {
    effect(() => {
      const user = this.user();
      if (user) untracked(() => this.voiceForm.load(new Set(user.voices.map((v) => v.id))));
    });
  }

  protected readonly initialsOf = initials;

  protected async setRole(ensembleId: string, roleId: string): Promise<boolean> {
    if (!roleId) return false;
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('system', 'setMembership', { userId: this.userId() }), { ensembleId, roleId }),
      { success: { key: 'system.user.roleSaved' } },
    );
    if (done) this.changed();
    return !!done;
  }

  protected startAdd(): void {
    this.newEnsembleId.set('');
    this.newRoleId.set('');
    this.adding.set(true);
  }

  protected addMembership(): void {
    if (!this.newEnsembleId() || !this.newRoleId() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.adding }, () => this.setRole(this.newEnsembleId(), this.newRoleId()));
  }

  protected async removeMembership(ensembleId: string, name: string): Promise<void> {
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('system', 'removeMembership', { userId: this.userId() }), { ensembleId }),
      { success: { key: 'system.user.membershipRemoved', params: { name } } },
    );
    if (done) this.changed();
  }

  protected toggleVoice(id: string): void {
    this.voiceForm.update((current) => toggleSetItem(current, id, MAX_PROFILE_VOICES), 'now');
  }

  protected async setAdmin(isAdmin: boolean): Promise<void> {
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('system', 'setAdmin', { userId: this.userId() }), { isAdmin }),
      { success: { key: isAdmin ? 'system.user.adminOn' : 'system.user.adminOff', params: { name: this.user()?.name ?? '' } } },
    );
    if (done) this.changed();
  }

  protected async setBlocked(block: boolean): Promise<void> {
    const name = this.user()?.name ?? '';
    const route = block ? 'blockUser' : 'unblockUser';
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', route, { userId: this.userId() })), {
      success: { key: block ? 'system.user.blockedDone' : 'system.user.unblockedDone', params: { name } },
    });
    if (done) this.details.reload();
  }

  protected async remove(): Promise<void> {
    const name = this.user()?.name ?? '';
    const done = await this.confirm.confirmedDelete('system.user.deleteTitle', 'system.user.deleteText', { name }, () => this.api.postVoid(apiUrl('system', 'deleteUser', { userId: this.userId() })), {
      success: { key: 'system.user.deleted', params: { name } },
    });
    if (!done) return;
    this.pending.discard();
    void this.router.navigateByUrl(this.usersPath);
  }

  private changed(): void {
    this.details.reload();
    if (this.isSelf()) void this.session.reload();
  }
}
