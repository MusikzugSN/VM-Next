import { Pipe, type PipeTransform } from '@angular/core';

import { dayMonthInput } from '../settings/statute/statute-format';

@Pipe({ name: 'dayMonth' })
export class DayMonthPipe implements PipeTransform {
  transform(value: string | null): string {
    return dayMonthInput(value);
  }
}
