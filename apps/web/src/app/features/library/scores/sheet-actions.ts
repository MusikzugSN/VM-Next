import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import type { ScoreSheetsResponse } from '@vm-web/shared';
import { VmIconButton } from '@vm-web/ui';

import { PluralPipe } from '../../../core/i18n/plural.pipe';

@Component({
  selector: 'vm-sheet-actions',
  imports: [NgIcon, TranslocoPipe, PluralPipe, VmIconButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  templateUrl: './sheet-actions.html',
})
export class SheetActions {
  readonly sheet = input.required<ScoreSheetsResponse['items'][number]>();
  readonly canDelete = input(false);
  readonly preview = output<void>();
  readonly remove = output<void>();
}
