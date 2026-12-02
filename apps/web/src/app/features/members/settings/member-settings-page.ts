import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES } from '@vm-web/shared';

import { CheckSettings } from './checks/check-settings';
import { MemberFieldsSettings } from './fields/member-fields-settings';
import { HonorSettings } from './honors/honor-settings';
import { MemberNumberSettings } from './numbers/member-number-settings';
import { ConsentTypesSettings } from './privacy/consent-types-settings';
import { RetentionSettings } from './privacy/retention-settings';
import { JoinSettingsComponent } from './join/join-settings';
import { StatuteSettings } from './statute/statute-settings';

type MemberSettingsTab = 'statute' | 'honors' | 'numbers' | 'fields' | 'checks' | 'privacy' | 'join';

@Component({
  selector: 'vm-member-settings-page',
  imports: [RouterLink, TranslocoPipe, StatuteSettings, MemberNumberSettings, CheckSettings, HonorSettings, ConsentTypesSettings, RetentionSettings, JoinSettingsComponent, MemberFieldsSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-settings-page.html',
})
export class MemberSettingsPage {
  readonly tab = input<string>();
  readonly section = input<string>();

  protected readonly path = APP_ROUTES.members.settings;
  protected readonly tabs: readonly MemberSettingsTab[] = ['statute', 'honors', 'numbers', 'fields', 'checks', 'privacy', 'join'];
  protected readonly current = computed<MemberSettingsTab>(() => {
    const wanted = this.tab() as MemberSettingsTab;
    return this.tabs.includes(wanted) ? wanted : this.tabs[0];
  });
}
