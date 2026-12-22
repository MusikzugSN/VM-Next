import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  ageStructureResponseSchema,
  APP_ROUTES,
  apiUrl,
  appPath,
  associationStatsResponseSchema,
  birthdaysResponseSchema,
  dataQualityReportResponseSchema,
  developmentResponseSchema,
  qualificationsReportResponseSchema,
  REPORT_GENDERS,
  REPORT_GROUPS,
  REPORT_KEYS,
  reportCatalogResponseSchema,
  votingListResponseSchema,
  type CheckTarget,
  type GenderCounts,
  type ReportGroup,
  type ReportKey,
} from '@vm-web/shared';
import { VmBadge, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, VmTable } from '@vm-web/ui';
import { of, type Observable } from 'rxjs';

import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ApiClient } from '../../../core/api/api-client';
import { PageProblem } from '../../../shared/ui/page-problem';
import { AgeGroupLabel } from '../ui/age-group-label';
import { DownloadMenu } from '../../../shared/ui/download-menu';

const YEAR_REPORTS: readonly ReportKey[] = ['development', 'birthdays-anniversaries'];
const DATELESS_REPORTS: readonly ReportKey[] = ['data-quality'];

@Component({
  selector: 'vm-reports-page',
  imports: [PluralPipe, DownloadMenu, RouterLink, TranslocoPipe, DatePipe, DecimalPipe, VmBadge, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, PageProblem, AgeGroupLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports-page.html',
})
export class ReportsPage {
  private readonly api = inject(ApiClient);
  private readonly router = inject(Router);

  readonly report = input<string>();
  readonly year = input<string>();
  readonly date = input<string>();

  protected readonly genders = REPORT_GENDERS;
  protected readonly groups = REPORT_GROUPS;
  protected readonly honorsPath = APP_ROUTES.members.taskHonors;
  protected readonly today = new Date().toLocaleDateString('sv-SE');
  protected readonly thisYear = new Date().getFullYear();
  protected readonly years = Array.from({ length: 6 }, (_, i) => this.thisYear + 1 - i);

  protected readonly current = computed<ReportKey>(() => {
    const wanted = this.report() as ReportKey;
    return REPORT_KEYS.includes(wanted) ? wanted : REPORT_KEYS[0];
  });
  protected readonly usesYear = computed(() => YEAR_REPORTS.includes(this.current()));
  protected readonly usesDate = computed(() => !this.usesYear() && !DATELESS_REPORTS.includes(this.current()));
  protected readonly selectedYear = computed(() => {
    const value = Number(this.year());
    return Number.isInteger(value) && value >= 1900 && value <= 2200 ? value : this.thisYear;
  });
  protected readonly selectedDate = computed(() => (/^\d{4}-\d{2}-\d{2}$/.test(this.date() ?? '') ? (this.date() as string) : this.today));

  protected readonly catalog = rxResource({ stream: () => this.api.get(apiUrl('reports', 'catalog'), reportCatalogResponseSchema) });
  protected readonly byGroup = computed(() => {
    const items = this.catalog.hasValue() ? this.catalog.value().items : [];
    return this.groups.map((group) => ({ group, keys: items.filter((i) => i.group === group).map((i) => i.key) }));
  });

  protected readonly development = this.resource('development', (q) => this.api.get(apiUrl('reports', 'development'), developmentResponseSchema, { year: q.year }));
  protected readonly ageStructure = this.resource('age-structure', (q) => this.api.get(apiUrl('reports', 'ageStructure'), ageStructureResponseSchema, { date: q.date }));
  protected readonly votingList = this.resource('voting-list', (q) => this.api.get(apiUrl('reports', 'votingList'), votingListResponseSchema, { date: q.date }));
  protected readonly birthdays = this.resource('birthdays-anniversaries', (q) => this.api.get(apiUrl('reports', 'birthdays'), birthdaysResponseSchema, { year: q.year }));
  protected readonly association = this.resource('association-stats', (q) => this.api.get(apiUrl('reports', 'associationStats'), associationStatsResponseSchema, { date: q.date }));
  protected readonly qualifications = this.resource('qualifications', (q) => this.api.get(apiUrl('reports', 'qualifications'), qualificationsReportResponseSchema, { date: q.date }));
  protected readonly dataQuality = this.resource('data-quality', () => this.api.get(apiUrl('reports', 'dataQuality'), dataQualityReportResponseSchema));

  protected readonly complete = computed(() => {
    const values: ({ complete: boolean } | null | undefined)[] = [
      this.development.value(),
      this.ageStructure.value(),
      this.votingList.value(),
      this.birthdays.value(),
      this.association.value(),
      this.qualifications.value(),
      this.dataQuality.value(),
    ];
    return values.every((v) => !v || v.complete);
  });

  protected readonly developmentMax = computed(() => {
    const d = this.development.value();
    return d ? Math.max(1, d.startCount + d.entries + d.withoutEntryDate, d.endCount) : 1;
  });
  protected readonly ageMax = computed(() => Math.max(1, ...(this.ageStructure.value()?.groups.map((g) => g.total) ?? [])));

  protected reportLink(key: ReportKey): string {
    return appPath(APP_ROUTES.members.report, { report: key });
  }

  protected periodQuery(): Record<string, string | null> {
    return { year: this.year() ?? null, date: this.date() ?? null };
  }

  protected setYear(value: string): void {
    this.navigate({ year: Number(value) === this.thisYear ? null : value, date: this.date() ?? null });
  }

  protected setDate(value: string): void {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    this.navigate({ year: this.year() ?? null, date: value === this.today ? null : value });
  }

  protected exportUrl(format: 'pdf' | 'xlsx'): string {
    return `${apiUrl('reports', 'export', { report: this.current() })}?format=${format}&year=${this.selectedYear()}&date=${this.selectedDate()}`;
  }

  protected memberLink(memberId: string): string {
    return appPath(APP_ROUTES.members.member, { memberId });
  }

  protected targetQuery(target: CheckTarget): Record<string, string | null> {
    return { tab: target === 'master-data' ? null : target };
  }

  protected sum(counts: GenderCounts): number {
    return this.genders.reduce((total, g) => total + counts[g], 0);
  }

  protected percent(value: number, max: number): string {
    return `${Math.round((Math.max(0, value) / max) * 1000) / 10}%`;
  }

  protected groupLabel(group: ReportGroup): string {
    return `members.reports.groups.${group}`;
  }

  private navigate(queryParams: Record<string, string | null>): void {
    void this.router.navigate([this.reportLink(this.current())], { queryParams });
  }

  private resource<T>(key: ReportKey, load: (q: { year: string; date: string }) => Observable<T>) {
    return rxResource({
      params: () => (this.current() === key ? { year: String(this.selectedYear()), date: this.selectedDate() } : null),
      stream: ({ params }) => (params ? load(params) : of(null)),
    });
  }
}
