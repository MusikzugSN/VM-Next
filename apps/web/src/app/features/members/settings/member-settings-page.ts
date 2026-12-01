import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES } from '@vm-web/shared';

import { CheckSettings } from './checks/check-settings';
import { MemberNumberSettings } from './numbers/member-number-settings';
import { StatuteSettings } from './statute/statute-settings';

type MemberSettingsTab = 'statute' | 'numbers' | 'checks';

@Component({
  selector: 'vm-member-settings-page',
  imports: [RouterLink, TranslocoPipe, StatuteSettings, MemberNumberSettings, CheckSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-settings-page.html',
})
export class MemberSettingsPage {
  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.members.settings;
  protected readonly tabs: readonly MemberSettingsTab[] = ['statute', 'numbers', 'checks'];
  protected readonly current = computed<MemberSettingsTab>(() => {
    const wanted = this.tab() as MemberSettingsTab;
    return this.tabs.includes(wanted) ? wanted : this.tabs[0];
  });
}
