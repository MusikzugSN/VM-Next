import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { VmButton } from '@vm-web/ui';

import { SessionStore } from '../../../core/auth/session.store';
import { CreateEntryDialog } from './create-entry-dialog';

@Component({
  selector: 'vm-create-entry-buttons',
  imports: [TranslocoPipe, NgIcon, VmButton, CreateEntryDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap gap-2 empty:hidden' },
  templateUrl: './create-entry-buttons.html',
})
export class CreateEntryButtons {
  private readonly session = inject(SessionStore);

  protected readonly canBook = () => this.session.can('accounting.book');
  protected readonly kind = signal<'booking' | 'transfer'>('booking');
  protected readonly open = signal(false);

  protected start(kind: 'booking' | 'transfer'): void {
    this.kind.set(kind);
    this.open.set(true);
  }
}
