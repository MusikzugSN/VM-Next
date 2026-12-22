import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { VmButton } from '@vm-web/ui';

import { isNotFound, problemCode } from './problem-code';

@Component({
  selector: 'vm-section-problem',
  imports: [TranslocoPipe, NgIcon, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './section-problem.html',
})
export class SectionProblem {
  readonly error = input.required<unknown>();
  readonly retry = output<void>();

  private readonly code = computed(() => problemCode(this.error()));
  protected readonly notFound = computed(() => isNotFound(this.code()));
  protected readonly messageKey = computed(() => `errors.${this.code()}`);
}
