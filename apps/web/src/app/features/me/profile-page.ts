import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLogOut, lucideMusic2, lucidePencil } from '@ng-icons/lucide';
import { RouterLink } from '@angular/router';
import { APP_ROUTES, apiUrl, profileResponseSchema } from '@vm-web/shared';

import { VmButton, VmCard } from '@vm-web/ui';

import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { initials } from '../../core/branding/branding.store';
import { PageProblem } from '../../shared/ui/page-problem';
import { MyMemberData } from './member-data/my-member-data';
import { VoiceSelectionDialog } from './ui/voice-selection-dialog';

@Component({
  selector: 'vm-me-profile-page',
  imports: [RouterLink, VmCard, NgIcon, TranslocoPipe, VmButton, PageProblem, VoiceSelectionDialog, MyMemberData],
  viewProviders: [provideIcons({ lucidePencil, lucideMusic2, lucideLogOut })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-page.html',
})
export class ProfilePage {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.me.profile;
  protected readonly tabs = ['account', 'member-data'] as const;
  protected readonly current = computed(() => (this.tab() === 'member-data' ? 'member-data' : 'account'));
  protected readonly editVoices = signal(false);
  protected readonly profile = rxResource({ stream: () => this.api.get(apiUrl('me', 'profile'), profileResponseSchema) });
  protected readonly initialsOf = initials;

  protected logout(): void {
    void this.session.logout();
  }
}
