import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { CheckSettings } from './checks/check-settings';
import { QualificationTypesSettings } from './honors/qualification-types-settings';
import { JoinSettingsComponent } from './join/join-settings';
import { MemberNumberSettings } from './numbers/member-number-settings';
import { ConsentTypesSettings } from './privacy/consent-types-settings';
import { RetentionSettings } from './privacy/retention-settings';
import { RulesSettings } from './rules/rules-settings';

@Component({
  selector: 'vm-member-settings-page',
  imports: [TranslocoPipe, RulesSettings, MemberNumberSettings, CheckSettings, QualificationTypesSettings, ConsentTypesSettings, RetentionSettings, JoinSettingsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-6' },
  templateUrl: './member-settings-page.html',
})
export class MemberSettingsPage {}
