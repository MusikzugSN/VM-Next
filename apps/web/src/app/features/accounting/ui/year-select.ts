import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { VmField, VmFieldLabel, VmSelect } from '@vm-web/ui';

export function currentYear(): number {
  return new Date().getFullYear();
}

export function yearFrom(value: string | undefined): number {
  return /^20\d{2}$/.test(value ?? '') ? Number(value) : currentYear();
}

@Component({
  selector: 'vm-year-select',
  imports: [TranslocoPipe, VmField, VmFieldLabel, VmSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './year-select.html',
})
export class YearSelect {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly year = input.required<number>();
  readonly years = input.required<readonly number[]>();

  protected readonly options = computed(() => [...new Set([this.year(), ...this.years()])].sort((a, b) => b - a));

  protected choose(value: string): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { year: Number(value) === currentYear() ? null : value }, queryParamsHandling: 'merge' });
  }
}
