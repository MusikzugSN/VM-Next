import { Pipe, type PipeTransform } from '@angular/core';

import { dayMonthInput } from '../settings/rules/rule-input';

@Pipe({ name: 'dayMonth' })
export class DayMonthPipe implements PipeTransform {
  transform(value: string | null): string {
    return dayMonthInput(value);
  }
}
