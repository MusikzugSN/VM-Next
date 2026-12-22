import { DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { PluralPipe } from '../i18n/plural.pipe';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCalendar, lucideClock, lucideFolderOpen, lucideHouse, lucideMusic, lucideUser } from '@ng-icons/lucide';
import { filter } from 'rxjs';
import { VmSheetImports, VmToaster } from '@vm-web/ui';

import { PrintDialog } from '../../features/print/print-dialog';
import { PrintServiceUpdateDialog } from '../../features/print/print-service-update-dialog';
import { UploadDialog } from '../../features/uploads/upload-dialog';
import { SessionStore } from '../auth/session.store';
import { BrandingStore } from '../branding/branding.store';
import { ClubLogo } from '../branding/club-logo';
import { ViewportService } from './viewport';
import { FloatingBarStore } from './floating-bar.store';
import { ReviewCountStore } from '../review/review-count.store';
import { isActive, isMyArea, mobileNavFor, sectionPathFor, type NavCheck } from './nav';
import { NavList } from './nav-list';
import { CurrentPage, type PageParent } from './page';
import { pageChanges } from './page-changes';
import { LegalLinks } from '../legal/legal-links';
import { UserMenu } from './user-menu';
import { ScrollHint } from '../../shared/ui/scroll-hint';
import { VoiceSwitcher } from './voice-switcher';

@Component({
  selector: 'vm-app-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    NgIcon,
    TranslocoPipe,
    PluralPipe,
    VmSheetImports,
    ScrollHint,
    ClubLogo,
    NavList,
    UserMenu,
    LegalLinks,
    VoiceSwitcher,
    UploadDialog,
    PrintDialog,
    PrintServiceUpdateDialog,
    VmToaster,
  ],
  viewProviders: [
    provideIcons({ lucideHouse, lucideFolderOpen, lucideCalendar, lucideUser, lucideMusic, lucideClock }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-shell.html',
})
export class AppShell {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  protected readonly viewport = inject(ViewportService);
  protected readonly branding = inject(BrandingStore);
  private readonly currentPage = inject(CurrentPage);
  protected readonly page = this.currentPage.data;
  protected readonly pageName = this.currentPage.name;
  protected readonly parents = computed<readonly PageParent[]>(() => {
    const own = this.currentPage.parents();
    if (own) return own;
    const { parentKey, parentPath } = this.page() ?? {};
    return parentKey && parentPath ? [{ key: parentKey, path: parentPath }] : [];
  });
  private readonly session = inject(SessionStore);
  protected readonly floatingBar = inject(FloatingBarStore).visible;
  protected readonly reviewCount = inject(ReviewCountStore).pending;
  protected readonly navOpen = signal(false);

  protected readonly url = signal(this.router.url);
  private readonly access = computed<NavCheck>(() => ({
    isMember: this.session.isMember(),
    isAdmin: this.session.access()?.isAdmin === true,
    can: (permission) => this.session.can(permission),
  }));
  protected readonly mobileNav = computed(() => mobileNavFor(this.url(), this.access()));
  protected readonly sectionPath = computed(() => sectionPathFor(this.page()?.sectionKey, this.page()?.sectionPath, this.access()));
  protected readonly isActive = isActive;
  protected readonly showMobileVoice = computed(() => this.viewport.isMobile() && isMyArea(this.url()));
  protected readonly showVoiceSwitcher = computed(() => !this.viewport.isMobile() && isMyArea(this.url()));

  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((event) => {
        this.url.set(event.urlAfterRedirects);
        this.navOpen.set(false);
      });

    pageChanges(this.router)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => afterNextRender(() => this.focusHeading(), { injector: this.injector }));
  }

  private focusHeading(): void {
    const main = this.document.getElementById('main');
    if (!main) return;
    const focus = (target: HTMLElement) => {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    };
    const heading = main.querySelector<HTMLElement>('h1');
    if (heading) return focus(heading);

    const startedOn = this.document.activeElement;
    const observer = new MutationObserver(() => {
      const late = main.querySelector<HTMLElement>('h1');
      if (!late) return;
      stop();
      if (this.document.activeElement === startedOn || this.document.activeElement === this.document.body) focus(late);
    });
    const timer = setTimeout(() => {
      stop();
      if (this.document.activeElement === startedOn || this.document.activeElement === this.document.body) focus(main);
    }, 3000);
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
    };
    observer.observe(main, { childList: true, subtree: true });
  }
}
