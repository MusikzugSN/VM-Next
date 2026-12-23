import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { PluralPipe } from '../i18n/plural.pipe';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideHandCoins, lucideCalendar, lucideCalendarCheck, lucideChartPie, lucideLandmark, lucideNotebookText, lucideReceiptText, lucideSearchCheck, lucideWallet, lucideChevronDown, lucideChevronRight, lucideAward, lucideBookMarked, lucideChartColumn, lucideMail, lucideClipboardCheck, lucideContact, lucideClock, lucideFolderOpen, lucideHouse, lucideMusic, lucideNetwork, lucideRuler, lucideFileText, lucideInbox, lucideScrollText, lucideSettings, lucideShieldCheck, lucideTag, lucideTags, lucideUser, lucideUsers } from '@ng-icons/lucide';

import { SessionStore } from '../auth/session.store';
import { AccountingCountStore } from '../accounting/accounting-count.store';
import { MemberTasksCountStore } from '../members/member-tasks-count.store';
import { ReviewCountStore } from '../review/review-count.store';
import { filter, map } from 'rxjs';

import { ignoreStorageErrors, readStoredStrings } from '../util/stored';
import { canSee, isActive, NAV_SECTIONS } from './nav';

const COLLAPSED_KEY = 'vm.nav.collapsed';
let instances = 0;

@Component({
  selector: 'vm-nav-list',
  imports: [RouterLink, NgIcon, TranslocoPipe, PluralPipe],
  viewProviders: [
    provideIcons({ lucideHandCoins, lucideCalendarCheck, lucideChartPie, lucideLandmark, lucideNotebookText, lucideReceiptText, lucideSearchCheck, lucideWallet, lucideChevronDown, lucideChevronRight, lucideBookMarked, lucideHouse, lucideRuler, lucideContact, lucideChartColumn, lucideMail, lucideFileText, lucideInbox, lucideScrollText, lucideFolderOpen, lucideCalendar, lucideTag, lucideMusic, lucideClock, lucideTags, lucideUser, lucideUsers, lucideNetwork, lucideShieldCheck, lucideSettings, lucideClipboardCheck, lucideAward }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nav-list.html',
})
export class NavList {
  private readonly session = inject(SessionStore);
  private readonly review = inject(ReviewCountStore);
  private readonly tasks = inject(MemberTasksCountStore);
  private readonly accounting = inject(AccountingCountStore);

  readonly navigate = output<void>();
  private readonly idPrefix = `nav-${++instances}`;

  private readonly router = inject(Router);
  protected readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly isActive = isActive;

  protected readonly reviewCount = this.review.pending;
  protected readonly tasksCount = this.tasks.open;
  protected readonly draftsCount = this.accounting.drafts;
  protected readonly receiptsCount = this.accounting.openReceipts;
  protected readonly claimsCount = this.accounting.openClaims;
  private readonly collapsed = signal(readStoredStrings(() => localStorage, COLLAPSED_KEY));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect(() => {
      this.url();
      host.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  protected toggle(section: string): void {
    this.collapsed.update((keys) => (keys.includes(section) ? keys.filter((key) => key !== section) : [...keys, section]));
    ignoreStorageErrors(() => localStorage.setItem(COLLAPSED_KEY, JSON.stringify(this.collapsed())));
  }

  protected listId(section: string): string {
    return `${this.idPrefix}-${section.replaceAll('.', '-')}`;
  }

  protected readonly sections = computed(() => {
    const check = { isMember: this.session.isMember(), isAdmin: this.session.access()?.isAdmin === true, canClaim: this.accounting.canClaim(), can: (p: Parameters<SessionStore['can']>[0]) => this.session.can(p) };
    return NAV_SECTIONS.map((section) => {
      const items = section.items.filter((item) => canSee(item.access, check));
      const current = items.some((item) => isActive(item, this.url()));
      return {
        ...section,
        items,
        current,
        open: current || !this.collapsed().includes(section.labelKey),
        reviews: items.some((item) => item.badge === 'review') ? this.reviewCount() : 0,
        tasks: items.some((item) => item.badge === 'member-tasks') ? this.tasksCount() : 0,
        accounting: (items.some((item) => item.badge === 'accounting-drafts') ? this.draftsCount() : 0) + (items.some((item) => item.badge === 'accounting-receipts') ? this.receiptsCount() : 0) + (items.some((item) => item.badge === 'accounting-claims') ? this.claimsCount() : 0),
      };
    }).filter((section) => section.items.length > 0);
  });
}
