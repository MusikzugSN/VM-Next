import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, printSetupEnsemblesResponseSchema } from '@vm-web/shared';

import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { usePageName } from '../../core/layout/page';
import { selectOr } from '../../core/util/resource-value';
import { LineupEditor } from './lineup-editor';
import { PrintRulesEditor } from './print-rules-editor';

@Component({
  selector: 'vm-print-setup-ensemble-page',
  imports: [RouterLink, NgIcon, TranslocoPipe, PrintRulesEditor, LineupEditor],
  viewProviders: [provideIcons({ lucideChevronLeft })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './print-setup-ensemble-page.html',
})
export class PrintSetupEnsemblePage {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  readonly ensembleId = input.required<string>();

  protected readonly listPath = APP_ROUTES.library.printSetup;
  protected readonly ensembles = rxResource({
    stream: () => this.api.get(apiUrl('print', 'setupEnsembles'), printSetupEnsemblesResponseSchema),
  });
  protected readonly showBack = computed(() => selectOr(this.ensembles, (v) => v.items.length > 1, false));
  protected readonly ensembleName = computed(() => selectOr(this.ensembles, (v) => v.items.find((e) => e.id === this.ensembleId())?.name ?? '', ''));
  protected readonly canEdit = computed(() => this.session.can('ensemble.print-setup', this.ensembleId()) || this.session.can('ensemble.edit', this.ensembleId()));

  constructor() {
    usePageName(() => this.ensembleName());
  }
}
