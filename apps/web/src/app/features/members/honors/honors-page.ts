import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  HONOR_LIMITS,
  honorsAwardedResponseSchema,
  honorsDueResponseSchema,
  honorsProposalsResponseSchema,
  type HonorCondition,
  type HonorDueItem,
  type HonorProposalItem,
  type HonorsProposalsResponse,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, VmTextarea } from '@vm-web/ui';
import { of } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { HonorConditions } from '../ui/honor-conditions';
import { DownloadMenu } from '../../../shared/ui/download-menu';
import { NgIcon } from '@ng-icons/core';
import { BackLink } from '../../../shared/ui/back-link';
import { selectOr } from '../../../core/util/resource-value';
import { TabNav } from '../../../shared/ui/tab-nav';

export const HONOR_TABS = ['due', 'proposals', 'awarded'] as const;
export type HonorTab = (typeof HONOR_TABS)[number];
type Decision = 'approve' | 'later' | 'agm';

@Component({
  selector: 'vm-honors-page',
  imports: [TabNav, BackLink, NgIcon, DownloadMenu, RouterLink, TranslocoPipe, DatePipe, VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, VmTextarea, FormDialog, SectionProblem, HonorConditions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './honors-page.html',
})
export class HonorsPage {
  protected readonly tasksPath = APP_ROUTES.members.tasks;
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  readonly tab = input<string>();
  readonly year = input<string>();

  protected readonly path = APP_ROUTES.members.taskHonors;
  protected readonly max = HONOR_LIMITS;
  protected readonly thisYear = new Date().getFullYear();
  protected readonly years = [this.thisYear - 1, this.thisYear, this.thisYear + 1, this.thisYear + 2];
  protected readonly current = computed<HonorTab>(() => {
    const wanted = this.tab() as HonorTab;
    return HONOR_TABS.includes(wanted) ? wanted : HONOR_TABS[0];
  });
  protected readonly selectedYear = computed(() => {
    const value = Number(this.year());
    return Number.isInteger(value) && value >= 1900 && value <= 2200 ? value : this.thisYear;
  });
  protected readonly canReport = computed(() => this.session.can('member.reports'));

  protected readonly due = rxResource({
    params: () => ({ year: this.selectedYear() }),
    stream: ({ params }) => this.api.get(apiUrl('honors', 'due'), honorsDueResponseSchema, { year: String(params.year) }),
  });
  protected readonly proposalsResource = rxResource({
    params: () => ({ year: this.selectedYear() }),
    stream: ({ params }) => this.api.get(apiUrl('honors', 'proposals'), honorsProposalsResponseSchema, { year: String(params.year) }),
  });
  private readonly decided = signal<HonorsProposalsResponse | null>(null);
  protected readonly proposals = computed(() => {
    const decided = this.decided();
    if (decided && decided.year === this.selectedYear()) return decided;
    return this.proposalsResource.hasValue() ? this.proposalsResource.value() : null;
  });
  protected readonly tabs = computed(() => {
    const counts: Partial<Record<HonorTab, number>> = { due: selectOr(this.due, (v) => v.items.length, 0), proposals: this.proposals()?.items.length };
    return HONOR_TABS.map((id) => ({ id, labelKey: `members.honors.page.tabs.${id}`, params: { year: this.selectedYear() }, count: counts[id] }));
  });
  protected readonly awarded = rxResource({
    params: () => (this.current() === 'awarded' ? { year: this.selectedYear() } : null),
    stream: ({ params }) => (params ? this.api.get(apiUrl('honors', 'awarded'), honorsAwardedResponseSchema, { year: String(params.year) }) : of(null)),
  });

  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly selectable = computed(() => (this.due.hasValue() ? this.due.value().items.filter((i) => i.canWrite) : []));
  protected readonly allSelected = computed(() => this.selectable().length > 0 && this.selectable().every((i) => this.selected().has(i.id)));

  protected readonly awarding = signal(false);
  protected readonly awardedOn = signal('');
  protected readonly occasion = signal('');
  protected readonly busy = signal(false);

  protected readonly deciding = signal(false);
  protected readonly proposal = signal<HonorProposalItem | null>(null);
  protected readonly decision = signal<Decision>('approve');
  protected readonly reason = signal('');
  protected readonly decisionValid = computed(() => this.proposal()?.rule.reason !== 'required' || !!this.reason().trim());

  constructor() {
    effect(() => {
      this.selectedYear();
      untracked(() => this.selected.set(new Set()));
    });
  }

  protected readonly basisCondition = (b: HonorDueItem['basis'][number]) => b.condition;

  protected metConditions(item: HonorProposalItem): HonorCondition[] {
    return item.basis.filter((b) => b.reachedOn !== null && b.reachedOn <= `${item.id.slice(-4)}-12-31`).map((b) => b.condition);
  }

  protected setYear(value: string): void {
    void this.router.navigate([this.path], { queryParams: { tab: this.tab() ?? null, year: Number(value) === this.thisYear ? null : value } });
  }

  protected memberLink(memberId: string): string {
    return appPath(APP_ROUTES.members.member, { memberId });
  }

  protected exportUrl(format: 'pdf' | 'xlsx', target: 'all' | 'association'): string {
    return `${apiUrl('honors', 'export')}?year=${this.selectedYear()}&format=${format}&target=${target}`;
  }

  protected toggle(item: HonorDueItem, checked: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      if (checked) next.add(item.id);
      else next.delete(item.id);
      return next;
    });
  }

  protected toggleAll(checked: boolean): void {
    this.selected.set(new Set(checked ? this.selectable().map((i) => i.id) : []));
  }

  protected startAward(): void {
    const today = new Date().toLocaleDateString('sv-SE');
    const year = this.selectedYear();
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const monthDay = today.slice(5) === '02-29' && !leap ? '02-28' : today.slice(5);
    this.awardedOn.set(Number(today.slice(0, 4)) === year ? today : `${year}-${monthDay}`);
    this.occasion.set('');
    this.awarding.set(true);
  }

  protected award(): void {
    const items = this.selectable()
      .filter((i) => this.selected().has(i.id))
      .map((i) => ({ memberId: i.member.id, ruleKey: i.rule.key }));
    if (!items.length || !this.awardedOn() || this.busy()) return;
    const body = { items, awardedOn: this.awardedOn(), occasion: this.occasion().trim() || null };
    void runDialogSave({ busy: this.busy, open: this.awarding }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('honors', 'award'), body, honorsAwardedResponseSchema), { success: { key: 'members.honors.page.awarded' } });
      if (done) {
        this.selected.set(new Set());
        this.due.reload();
      }
      return !!done;
    });
  }

  protected startDecision(item: HonorProposalItem, decision: Decision): void {
    this.proposal.set(item);
    this.decision.set(decision);
    this.reason.set(item.reason ?? '');
    this.deciding.set(true);
  }

  protected decide(): void {
    const item = this.proposal();
    if (!item || !this.decisionValid() || this.busy()) return;
    const body = { decision: this.decision(), reason: this.reason().trim() || null };
    void runDialogSave({ busy: this.busy, open: this.deciding }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('honors', 'decide', { proposalId: item.id }), body, honorsProposalsResponseSchema), {
        success: { key: 'members.honors.page.decided' },
      });
      if (done) {
        this.decided.set(done.value);
        this.due.reload();
      }
      return !!done;
    });
  }
}
