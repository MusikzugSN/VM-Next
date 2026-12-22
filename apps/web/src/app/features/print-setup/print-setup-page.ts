import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, appPath, printSetupEnsemblesResponseSchema } from '@vm-web/shared';

import { VmButton, VmCard } from '@vm-web/ui';

import { ApiClient } from '../../core/api/api-client';

export const printSetupEnsemblePath = (ensembleId: string): string => appPath(APP_ROUTES.library.printSetupEnsemble, { ensembleId });

@Component({
  selector: 'vm-print-setup-page',
  imports: [RouterLink, NgIcon, TranslocoPipe, VmButton, VmCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './print-setup-page.html',
})
export class PrintSetupPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  protected readonly pathFor = printSetupEnsemblePath;
  protected readonly ensembles = rxResource({
    stream: () => this.api.get(apiUrl('print', 'setupEnsembles'), printSetupEnsemblesResponseSchema),
  });

  constructor() {
    effect(() => {
      if (!this.ensembles.hasValue()) return;
      const items = this.ensembles.value().items;
      if (items.length === 1) void this.router.navigateByUrl(printSetupEnsemblePath(items[0].id), { replaceUrl: true });
    });
  }
}
