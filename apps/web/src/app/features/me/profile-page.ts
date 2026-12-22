import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, profileResponseSchema } from '@vm-web/shared';

import { VmButton, VmCard } from '@vm-web/ui';

import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { initials } from '../../core/branding/branding.store';
import { SectionProblem } from '../../shared/ui/section-problem';
import { MyMemberData } from './member-data/my-member-data';
import { VoiceSelectionDialog } from './ui/voice-selection-dialog';
import { TabNav } from '../../shared/ui/tab-nav';

@Component({
  selector: 'vm-me-profile-page',
  imports: [TabNav, VmCard, NgIcon, TranslocoPipe, VmButton, SectionProblem, VoiceSelectionDialog, MyMemberData],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile-page.html',
})
export class ProfilePage {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.me.profile;
  protected readonly tabs = ['account', 'member-data'].map((id) => ({ id, labelKey: `me.profile.tabs.${id}` }));
  protected readonly current = computed(() => (this.tab() === 'member-data' ? 'member-data' : 'account'));
  protected readonly editVoices = signal(false);
  protected readonly profile = rxResource({ stream: () => this.api.get(apiUrl('me', 'profile'), profileResponseSchema) });
  protected readonly initialsOf = initials;

  protected logout(): void {
    void this.session.logout();
  }
}
