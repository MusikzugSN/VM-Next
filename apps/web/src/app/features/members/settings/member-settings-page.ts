import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES } from '@vm-web/shared';

import { StatuteSettings } from './statute/statute-settings';

type MemberSettingsTab = 'statute';

@Component({
  selector: 'vm-member-settings-page',
  imports: [RouterLink, TranslocoPipe, StatuteSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-settings-page.html',
})
export class MemberSettingsPage {
  readonly tab = input<string>();

  protected readonly path = APP_ROUTES.members.settings;
  protected readonly tabs: readonly MemberSettingsTab[] = ['statute'];
  protected readonly current = computed<MemberSettingsTab>(() => {
    const wanted = this.tab() as MemberSettingsTab;
    return this.tabs.includes(wanted) ? wanted : this.tabs[0];
  });
}
