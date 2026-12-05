import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCheck } from '@ng-icons/lucide';
import { apiUrl, MEMBER_LIMITS, memberListResponseSchema, type GuardianInput } from '@vm-web/shared';
import { VmField, VmFieldLabel, VmInput } from '@vm-web/ui';
import { of } from 'rxjs';

import { ApiClient } from '../../../core/api/api-client';
import { debounced } from '../../../core/util/debounced';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { SearchField } from '../../../shared/ui/search-field';

export interface GuardianChoice {
  input: GuardianInput;
  name: string;
}

type GuardianKind = GuardianInput['kind'];

@Component({
  selector: 'vm-guardian-dialog',
  imports: [TranslocoPipe, NgIcon, VmField, VmFieldLabel, VmInput, FormDialog, SearchField],
  viewProviders: [provideIcons({ lucideCheck })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './guardian-dialog.html',
})
export class GuardianDialog {
  private readonly api = inject(ApiClient);

  readonly open = model(false);
  readonly excludeIds = input<readonly string[]>([]);
  readonly save = input.required<(choice: GuardianChoice) => Promise<boolean>>();

  protected readonly limits = MEMBER_LIMITS;
  protected readonly kind = signal<GuardianKind>('person');
  protected readonly firstName = signal('');
  protected readonly lastName = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly street = signal('');
  protected readonly postalCode = signal('');
  protected readonly city = signal('');
  protected readonly search = signal('');
  private readonly query = debounced(this.search);
  protected readonly picked = signal<{ id: string; name: string } | null>(null);
  protected readonly busy = signal(false);

  protected readonly results = rxResource({
    params: () => (this.kind() === 'member' ? this.query().trim() : ''),
    stream: ({ params }) =>
      params ? this.api.get(apiUrl('members', 'list'), memberListResponseSchema, { q: params, limit: 10, showExited: 'true' }) : of({ items: [], nextCursor: null }),
  });
  protected readonly candidates = computed(() => {
    const excluded = new Set(this.excludeIds());
    return (this.results.hasValue() ? this.results.value().items : []).filter((m) => !excluded.has(m.id));
  });

  protected readonly valid = computed(() => (this.kind() === 'member' ? this.picked() !== null : !!this.firstName().trim() && !!this.lastName().trim()));

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.kind.set('person');
        this.firstName.set('');
        this.lastName.set('');
        this.phone.set('');
        this.email.set('');
        this.street.set('');
        this.postalCode.set('');
        this.city.set('');
        this.search.set('');
        this.picked.set(null);
      });
    });
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const picked = this.picked();
    const choice: GuardianChoice =
      this.kind() === 'member' && picked
        ? { input: { kind: 'member', memberId: picked.id }, name: picked.name }
        : {
            input: {
              kind: 'person',
              firstName: this.firstName().trim(),
              lastName: this.lastName().trim(),
              phone: this.phone().trim() || null,
              email: this.email().trim() || null,
              street: this.street().trim() || null,
              postalCode: this.postalCode().trim() || null,
              city: this.city().trim() || null,
            },
            name: `${this.firstName().trim()} ${this.lastName().trim()}`,
          };
    void runDialogSave({ busy: this.busy, open: this.open }, () => this.save()(choice));
  }
}
