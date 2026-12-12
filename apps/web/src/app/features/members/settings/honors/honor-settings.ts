import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES } from '@vm-web/shared';

import { HonorRulesSettings } from './honor-rules-settings';
import { QualificationTypesSettings } from './qualification-types-settings';

type HonorSection = 'types' | 'rules';

@Component({
  selector: 'vm-honor-settings',
  imports: [RouterLink, TranslocoPipe, HonorRulesSettings, QualificationTypesSettings],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './honor-settings.html',
})
export class HonorSettings {
  readonly section = input<string>();

  protected readonly path = APP_ROUTES.members.settings;
  protected readonly sections: readonly HonorSection[] = ['types', 'rules'];
  protected readonly current = computed<HonorSection>(() => (this.section() === 'rules' ? 'rules' : 'types'));
}
