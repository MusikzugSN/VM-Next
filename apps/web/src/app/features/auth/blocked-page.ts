import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLock, lucideLogIn, lucideMail } from '@ng-icons/lucide';
import { APP_ROUTES } from '@vm-web/shared';

import { VmButton, VmCard } from '@vm-web/ui';

import { BrandingStore } from '../../core/branding/branding.store';
import { ClubLogo } from '../../core/branding/club-logo';
import { LegalLinks } from '../../core/legal/legal-links';

@Component({
  selector: 'vm-blocked-page',
  imports: [VmCard, RouterLink, TranslocoPipe, NgIcon, VmButton, ClubLogo, LegalLinks],
  viewProviders: [provideIcons({ lucideLock, lucideLogIn, lucideMail })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './blocked-page.html',
})
export class BlockedPage {
  private readonly branding = inject(BrandingStore);
  protected readonly loginPath = APP_ROUTES.login;
  protected readonly clubName = computed(() => this.branding.clubName() ?? 'VM-Web');
  protected readonly imprint = computed(() => this.branding.branding()?.imprint);
}
