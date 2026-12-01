import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';
import { apiUrl, memberListResponseSchema, memberMembershipResponseSchema, membershipDetailSchema, type LimitBreach, type MembershipDetail, type MembershipModelRef } from '@vm-web/shared';
import { VmButton, VmField, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';
import { of } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { debounced } from '../../../core/util/debounced';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SearchField } from '../../../shared/ui/search-field';
import { limitBreachesOf } from '../ui/limit-problem';

@Component({
  selector: 'vm-add-person-dialog',
  imports: [TranslocoPipe, NgIcon, VmButton, VmField, VmFieldLabel, VmInput, VmSelect, FormDialog, SearchField],
  viewProviders: [provideIcons({ lucideCheck })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './add-person-dialog.html',
})
export class AddPersonDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly membership = input.required<MembershipDetail>();
  readonly added = output<MembershipDetail>();
  readonly ownCreated = output<void>();

  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly picked = signal<{ id: string; name: string } | null>(null);
  protected readonly from = signal('');
  protected readonly busy = signal(false);
  protected readonly breaches = signal<LimitBreach[] | null>(null);
  protected readonly ownModelKey = signal('');

  protected readonly singleModels = computed<MembershipModelRef[]>(() => this.membership().models.filter((m) => !m.isGroup));
  protected readonly results = rxResource({
    params: () => this.query().trim(),
    stream: ({ params }) => (params ? this.api.get(apiUrl('members', 'list'), memberListResponseSchema, { q: params, limit: 10 }) : of({ items: [], nextCursor: null })),
  });
  protected readonly candidates = computed(() => {
    const inside = new Set(this.membership().persons.flatMap((p) => (p.visible ? [p.memberId] : [])));
    return (this.results.hasValue() ? this.results.value().items : []).filter((m) => !inside.has(m.id));
  });
  protected readonly valid = computed(() => !!this.picked() && !!this.from() && this.breaches() === null);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.search.set('');
        this.picked.set(null);
        this.from.set(this.membership().today);
        this.breaches.set(null);
        this.ownModelKey.set(this.singleModels()[0]?.key ?? '');
      });
    });
  }

  protected pick(member: { id: string; name: string }): void {
    this.picked.set(member);
    this.breaches.set(null);
  }

  protected submit(): void {
    const picked = this.picked();
    if (!picked || !this.valid() || this.busy()) return;
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(
        () => this.api.post(apiUrl('memberships', 'addPerson', { membershipId: this.membership().id }), { memberId: picked.id, from: this.from() }, membershipDetailSchema),
        { success: { key: 'members.membership.personAdded', params: { name: picked.name } }, onProblem: (error) => this.onLimit(error) },
      );
      if (done) this.added.emit(done.value);
      return !!done;
    });
  }

  protected async createOwn(): Promise<void> {
    const picked = this.picked();
    if (!picked || !this.ownModelKey() || this.busy()) return;
    await runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(
        () => this.api.post(apiUrl('members', 'createMembership', { memberId: picked.id }), { modelKey: this.ownModelKey(), from: this.from() }, memberMembershipResponseSchema),
        { success: { key: 'members.membership.created' } },
      );
      if (done) this.ownCreated.emit();
      return !!done;
    });
  }

  protected chooseOther(): void {
    this.picked.set(null);
    this.breaches.set(null);
  }

  private onLimit(error: unknown): boolean {
    const breaches = limitBreachesOf(error);
    if (!breaches) return false;
    this.breaches.set(breaches);
    return true;
  }
}
