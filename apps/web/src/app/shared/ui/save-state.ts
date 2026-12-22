import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { VmButton } from '@vm-web/ui';

import type { AutoSave } from '../../core/forms/auto-save';

@Component({
  selector: 'vm-save-state',
  imports: [NgIcon, TranslocoPipe, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center gap-x-4 gap-y-1 text-body-medium text-muted-foreground' },
  templateUrl: './save-state.html',
})
export class SaveState {
  readonly form = input.required<Pick<AutoSave<unknown>, 'status' | 'errorKey' | 'canRevert' | 'retry' | 'revert'>>();
}
