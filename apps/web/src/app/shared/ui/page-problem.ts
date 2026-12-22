import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { VmButton } from '@vm-web/ui';

import { isNotFound, problemCode } from './problem-code';

@Component({
  selector: 'vm-page-problem',
  imports: [RouterLink, TranslocoPipe, NgIcon, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-problem.html',
})
export class PageProblem {
  readonly error = input<unknown>();
  readonly notFoundKey = input('pages.notFound.title');
  readonly backPath = input.required<string>();
  readonly backKey = input.required<string>();
  readonly retry = output<void>();

  private readonly code = computed(() => problemCode(this.error()));
  protected readonly notFound = computed(() => isNotFound(this.code()));
  protected readonly titleKey = computed(() => (this.notFound() ? this.notFoundKey() : 'errors.title'));
  protected readonly messageKey = computed(() => `errors.${this.code()}`);
}
