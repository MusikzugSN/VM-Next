import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, appPath, type EntryRow } from '@vm-web/shared';
import { VmCard, VmTable } from '@vm-web/ui';

import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { ViewportService } from '../../../core/layout/viewport';
import { EntryStatus } from '../ui/entry-status';
import { EuroPipe } from '../ui/euro.pipe';

@Component({
  selector: 'vm-entry-list',
  imports: [DatePipe, RouterLink, TranslocoPipe, PluralPipe, VmCard, VmTable, EntryStatus, EuroPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  templateUrl: './entry-list.html',
})
export class EntryList {
  protected readonly viewport = inject(ViewportService);

  readonly entries = input.required<readonly EntryRow[]>();
  readonly total = input<{ count: number; sumCents: number } | null>(null);

  protected link(entry: EntryRow): string {
    return appPath(APP_ROUTES.accounting.entry, { entryId: entry.id });
  }

  protected assignment(entry: EntryRow): string {
    const [split] = entry.splits;
    return entry.splits.length === 1 ? [split.area, split.project].filter(Boolean).join(' · ') : '';
  }
}
