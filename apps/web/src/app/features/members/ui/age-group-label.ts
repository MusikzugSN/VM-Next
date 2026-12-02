import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { AgeGroup } from '@vm-web/shared';

@Component({
  selector: 'vm-age-group-label',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './age-group-label.html',
})
export class AgeGroupLabel {
  readonly group = input.required<AgeGroup>();
}
