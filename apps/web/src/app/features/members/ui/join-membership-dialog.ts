import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, groupSearchResponseSchema, membershipDetailSchema, type GroupSearchResponse, type MembershipDetail } from '@vm-web/shared';
import { VmBadge, VmButton, VmField, VmFieldLabel, VmInput } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { debounced } from '../../../core/util/debounced';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SearchField } from '../../../shared/ui/search-field';
import { limitBreachesOf } from './limit-problem';
import { NgIcon } from '@ng-icons/core';

export type GroupChoice = GroupSearchResponse['items'][number];

@Component({
  selector: 'vm-join-membership-dialog',
  imports: [NgIcon, TranslocoPipe, PluralPipe, VmBadge, VmButton, VmField, VmFieldLabel, VmInput, FormDialog, SearchField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './join-membership-dialog.html',
})
export class JoinMembershipDialog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly open = model(false);
  readonly name = input('');
  readonly memberId = input<string | null>(null);
  readonly birthDate = input<string | null>(null);
  readonly date = input.required<string>();
  readonly picked = output<GroupChoice>();
  readonly joined = output<MembershipDetail>();
  readonly newInstead = output<void>();

  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly from = signal('');
  protected readonly choice = signal<GroupChoice | null>(null);
  protected readonly full = signal(false);
  protected readonly busy = signal(false);

  protected readonly results = rxResource({
    params: () => (this.open() ? { q: this.query().trim() || undefined, memberId: this.memberId() ?? undefined, birthDate: this.memberId() ? undefined : (this.birthDate() ?? undefined), date: this.from() || this.date() } : undefined),
    stream: ({ params }) => this.api.get(apiUrl('memberships', 'groupSearch'), groupSearchResponseSchema, params),
  });
  protected readonly items = computed(() => (this.results.hasValue() ? this.results.value().items : []));
  protected readonly role = computed(() => (this.results.hasValue() ? this.results.value().role : null));
  protected readonly valid = computed(() => !!this.choice() && !!this.from());
  protected readonly showFull = computed(() => this.full() || this.choice()?.fits === false);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.search.set('');
        this.choice.set(null);
        this.full.set(false);
        this.from.set(this.date());
      });
    });
  }

  protected select(item: GroupChoice): void {
    this.choice.set(item);
    this.full.set(false);
  }

  protected instead(): void {
    this.open.set(false);
    this.newInstead.emit();
  }

  protected submit(): void {
    const choice = this.choice();
    if (!choice || !this.valid() || this.busy()) return;
    const memberId = this.memberId();
    if (!memberId) {
      this.picked.emit(choice);
      this.open.set(false);
      return;
    }
    void runDialogSave({ busy: this.busy, open: this.open }, async () => {
      const done = await this.actions.runOnce(
        () => this.api.post(apiUrl('memberships', 'addPerson', { membershipId: choice.membershipId }), { memberId, from: this.from() }, membershipDetailSchema),
        {
          success: { key: 'members.join.added' },
          onProblem: (error) => {
            if (!limitBreachesOf(error)) return false;
            this.full.set(true);
            return true;
          },
        },
      );
      if (done) this.joined.emit(done.value);
      return !!done;
    });
  }
}
