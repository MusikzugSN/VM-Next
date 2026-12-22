import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, appPath, type MembershipDetail, type VisibleMembershipPerson } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmTable } from '@vm-web/ui';

import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { MemberTasksCountStore } from '../../../core/members/member-tasks-count.store';
import { familyName, visibleNames } from '../ui/membership-names';
import { MembershipOccupancy } from '../ui/membership-occupancy';
import { ModelFee } from '../ui/model-fee';
import { YearEndActions } from '../ui/year-end-actions';
import { YearEndText } from '../ui/year-end-text';
import { AddPersonDialog } from './add-person-dialog';
import { ChangeModelDialog } from './change-model-dialog';
import { OverrideDialog } from './override-dialog';
import { PayerDialog } from './payer-dialog';
import { RemovePersonDialog } from './remove-person-dialog';
import { NgIcon } from '@ng-icons/core';

@Component({
  selector: 'vm-membership-view',
  imports: [
    NgIcon,
    RouterLink,
    TranslocoPipe,
    DatePipe,
    PluralPipe,
    VmBadge,
    VmButton,
    VmCard,
    VmTable,
    MembershipOccupancy,
    ModelFee,
    YearEndText,
    YearEndActions,
    AddPersonDialog,
    ChangeModelDialog,
    OverrideDialog,
    PayerDialog,
    RemovePersonDialog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './membership-view.html',
})
export class MembershipView {
  private readonly counts = inject(MemberTasksCountStore);

  readonly membership = input.required<MembershipDetail>();
  readonly embedded = input(false);
  readonly changed = output<MembershipDetail>();
  readonly reload = output<void>();

  protected readonly adding = signal(false);
  protected readonly changingModel = signal(false);
  protected readonly overriding = signal(false);
  protected readonly choosingPayer = signal(false);
  protected readonly removing = signal(false);
  protected readonly removed = signal<VisibleMembershipPerson | null>(null);

  protected readonly names = computed(() => familyName(visibleNames(this.membership())));
  protected readonly visible = computed(() => this.membership().persons.flatMap((p) => (p.visible ? [p] : [])));
  protected readonly hiddenCount = computed(() => this.membership().persons.filter((p) => !p.visible).length);
  protected readonly isGroup = computed(() => this.membership().model.isGroup);
  protected readonly lastModelStart = computed(() => this.membership().modelSince);
  protected readonly pagePath = computed(() => appPath(APP_ROUTES.members.membership, { membershipId: this.membership().id }));
  protected readonly yearNow = computed(() => this.membership().occupancy.referenceDay.slice(0, 4));
  protected readonly yearNext = computed(() => this.membership().nextOccupancy.referenceDay.slice(0, 4));

  protected memberLink(person: VisibleMembershipPerson): string {
    return appPath(APP_ROUTES.members.member, { memberId: person.memberId });
  }

  protected startRemove(person: VisibleMembershipPerson): void {
    this.removed.set(person);
    this.removing.set(true);
  }

  protected apply(detail: MembershipDetail): void {
    this.counts.refresh();
    this.changed.emit(detail);
  }

  protected refresh(): void {
    this.counts.refresh();
    this.reload.emit();
  }
}
