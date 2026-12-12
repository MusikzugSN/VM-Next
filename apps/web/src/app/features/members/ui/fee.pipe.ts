import { formatCurrency } from '@angular/common';
import { inject, LOCALE_ID, Pipe, type PipeTransform } from '@angular/core';

@Pipe({ name: 'fee' })
export class FeePipe implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);

  transform(cents: number | null | undefined): string {
    return cents === null || cents === undefined ? '–' : formatCurrency(cents / 100, this.locale, '€', 'EUR', '1.0-2');
  }
}
