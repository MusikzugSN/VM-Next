import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES } from '@vm-web/shared';

import { isApiProblem, type ApiProblem } from '../../core/api/api-problem';

const NOT_FOUND_CODES = ['not-found', 'folder-not-found'];

function hasInvalidParams(error: ApiProblem): boolean {
  return error.code === 'validation-failed' && Object.keys(error.fieldErrors('/params')).length > 0;
}

/**
 * Loading a page failed: „nicht gefunden“ for 404 (also for elements the person may not see, the API
 * does not reveal them), otherwise the general message.
 */
@Component({
  selector: 'vm-page-problem',
  imports: [RouterLink, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './page-problem.html',
})
export class PageProblem {
  readonly error = input<unknown>();

  readonly notFoundKey = input('pages.notFound.title');

  protected readonly homePath = APP_ROUTES.me.root;
  private readonly code = computed(() => {
    const error = this.error();
    if (!isApiProblem(error)) return 'unknown';
    return hasInvalidParams(error) ? 'not-found' : error.code;
  });
  protected readonly titleKey = computed(() => (NOT_FOUND_CODES.includes(this.code()) ? this.notFoundKey() : 'errors.title'));
  protected readonly messageKey = computed(() => `errors.${this.code()}`);
}
