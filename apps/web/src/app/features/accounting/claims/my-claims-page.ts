import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, claimOptionsResponseSchema, myClaimsResponseSchema } from '@vm-web/shared';
import { VmButton } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { cursorList } from '../../../core/api/cursor-list';
import { selectOr } from '../../../core/util/resource-value';
import { ListState } from '../../../shared/ui/list-state';
import { ClaimList } from './claim-list';

@Component({
  selector: 'vm-my-claims-page',
  imports: [RouterLink, TranslocoPipe, NgIcon, VmButton, ListState, ClaimList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-claims-page.html',
})
export class MyClaimsPage {
  private readonly api = inject(ApiClient);

  protected readonly routes = APP_ROUTES.me;
  private readonly options = rxResource({ stream: () => this.api.get(apiUrl('accounting', 'claimOptions'), claimOptionsResponseSchema) });
  protected readonly available = computed(() => selectOr(this.options, (options) => options.ensembles.length > 0, true));
  protected readonly list = cursorList({
    params: () => true,
    fetch: (_, cursor) => this.api.get(apiUrl('accounting', 'myClaims'), myClaimsResponseSchema, { cursor }),
  });
}
