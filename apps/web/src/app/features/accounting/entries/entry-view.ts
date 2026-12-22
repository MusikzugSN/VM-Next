import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { AccountingOptionsResponse, EntryDetailsResponse } from '@vm-web/shared';
import { VmCard, VmTable } from '@vm-web/ui';

import { EuroPipe } from '../ui/euro.pipe';

type NamedList = 'accounts' | 'categories' | 'areas' | 'projects';

@Component({
  selector: 'vm-entry-view',
  imports: [DatePipe, TranslocoPipe, VmCard, VmTable, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './entry-view.html',
})
export class EntryView {
  readonly entry = input.required<EntryDetailsResponse>();
  readonly options = input.required<AccountingOptionsResponse>();

  protected nameOf(list: NamedList, id: string | null): string {
    return this.options()[list].find((item) => item.id === id)?.name ?? '–';
  }
}
