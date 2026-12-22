import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { accountingReportResponseSchema, APP_ROUTES, apiUrl } from '@vm-web/shared';
import { VmBadge, VmCard, VmField, VmFieldLabel, VmSelect, VmTable } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { withQuery } from '../../../core/api/urls';
import { DownloadMenu, type DownloadOption } from '../../../shared/ui/download-menu';
import { valueOr } from '../../../core/util/resource-value';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { TabNav, type Tab } from '../../../shared/ui/tab-nav';
import { EuroPipe } from '../ui/euro.pipe';
import { yearFrom, YearSelect } from '../ui/year-select';

const VIEWS = ['cash', 'areas', 'projects', 'export'] as const;

@Component({
  selector: 'vm-accounting-reports-page',
  imports: [TranslocoPipe, VmBadge, VmCard, VmField, VmFieldLabel, VmSelect, VmTable, DownloadMenu, SectionProblem, TabNav, EuroPipe, YearSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports-page.html',
})
export class ReportsPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly tab = input<string>();
  readonly year = input<string>();
  readonly ensemble = input<string>();

  protected readonly path = APP_ROUTES.accounting.reports;
  protected readonly view = computed(() => VIEWS.find((view) => view === this.tab()) ?? VIEWS[0]);
  protected readonly selectedYear = computed(() => yearFrom(this.year()));
  private readonly query = computed(() => ({ year: this.selectedYear(), ensembleId: this.ensemble() }));
  protected readonly report = rxResource({
    params: () => this.query(),
    stream: ({ params }) => this.api.get(apiUrl('accounting', 'report'), accountingReportResponseSchema, params),
  });
  protected readonly data = computed(() => valueOr(this.report, null));
  protected readonly tabs: readonly Tab[] = VIEWS.map((id) => ({ id, labelKey: `accounting.reports.tabs.${id}` }));
  protected readonly downloads = computed<DownloadOption[]>(() => {
    const url = apiUrl('accounting', 'reportExport');
    return [
      { href: withQuery(url, { ...this.query(), format: 'pdf' }), format: 'pdf' },
      { href: withQuery(url, { ...this.query(), format: 'xlsx' }), format: 'excel' },
    ];
  });
  protected readonly journal = computed<DownloadOption[]>(() => [{ href: withQuery(apiUrl('accounting', 'journalExport'), this.query()), format: 'csv' }]);

  protected chooseEnsemble(value: string): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ensemble: value || null }, queryParamsHandling: 'merge' });
  }
}
