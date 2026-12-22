import { Pipe, type PipeTransform } from '@angular/core';
import { formatEuro } from '@vm-web/shared';

@Pipe({ name: 'euro' })
export class EuroPipe implements PipeTransform {
  transform(cents: number | null | undefined): string {
    return cents === null || cents === undefined ? '–' : formatEuro(cents);
  }
}
