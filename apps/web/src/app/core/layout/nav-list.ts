import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCalendar,
  lucideAward,
  lucideChartColumn,
  lucideMail,
  lucideClipboardCheck,
  lucideContact,
  lucideUserCog,
  lucideCalendarCog,
  lucideClock,
  lucideFolderCog,
  lucideFolderOpen,
  lucideHouse,
  lucideMusic,
  lucideMusic2,
  lucideNetwork,
  lucideArchive,
  lucideFileText,
  lucideFileUp,
  lucideInbox,
  lucidePrinter,
  lucideScrollText,
  lucideSettings,
  lucideShieldCheck,
  lucideTag,
  lucideTags,
  lucideUpload,
  lucideUser,
  lucideUsers,
} from '@ng-icons/lucide';

import { SessionStore } from '../auth/session.store';
import { MemberChecksCountStore } from '../members/member-checks-count.store';
import { ReviewCountStore } from '../review/review-count.store';
import { filter, map } from 'rxjs';

import { canSee, isActive, NAV_SECTIONS } from './nav';

@Component({
  selector: 'vm-nav-list',
  imports: [RouterLink, NgIcon, TranslocoPipe],
  viewProviders: [
    provideIcons({
      lucideHouse,
      lucideContact,
      lucideArchive,
      lucideChartColumn,
      lucideMail,
      lucideFileText,
      lucideFileUp,
      lucideInbox,
      lucideScrollText,
      lucideUserCog,
      lucideFolderOpen,
      lucideCalendar,
      lucideTag,
      lucideMusic,
      lucideClock,
      lucideFolderCog,
      lucideCalendarCog,
      lucideTags,
      lucideUpload,
      lucideUser,
      lucideMusic2,
      lucidePrinter,
      lucideUsers,
      lucideNetwork,
      lucideShieldCheck,
      lucideSettings,
      lucideClipboardCheck,
      lucideAward,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nav-list.html',
})
export class NavList {
  private readonly session = inject(SessionStore);
  private readonly review = inject(ReviewCountStore);
  private readonly checks = inject(MemberChecksCountStore);

  readonly navigate = output<void>();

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
  protected readonly checksCount = this.checks.open;
  protected readonly sections = computed(() => {
    const check = { isMember: this.session.isMember(), isAdmin: this.session.access()?.isAdmin === true, can: (p: Parameters<SessionStore['can']>[0]) => this.session.can(p) };
    return NAV_SECTIONS.map((section) => ({ ...section, items: section.items.filter((item) => canSee(item.access, check)) })).filter(
      (section) => section.items.length > 0,
    );
  });
}
