import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideX } from '@ng-icons/lucide';
import { apiUrl, memberEnsemblesResponseSchema, type MemberEnsemblesResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { FormDialog, runDialogSave } from '../../../shared/ui/form-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';
import { TreeLabelPipe } from '../../../shared/ui/tree-label.pipe';

type Assignment = MemberEnsemblesResponse['items'][number];

@Component({
  selector: 'vm-member-ensembles',
  imports: [TranslocoPipe, NgIcon, DatePipe, VmButton, VmCard, VmField, VmFieldLabel, VmIconButton, VmInput, VmSelect, FormDialog, PageProblem, TreeLabelPipe],
  viewProviders: [provideIcons({ lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-ensembles.html',
})
export class MemberEnsembles {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);
  readonly changed = output<void>();

  protected readonly resource = rxResource({
    params: () => this.memberId(),
    stream: ({ params }) => this.api.get(apiUrl('members', 'ensembles', { memberId: params }), memberEnsemblesResponseSchema),
  });
  protected readonly data = signal<MemberEnsemblesResponse | null>(null);
  protected readonly current = computed(() => this.data() ?? (this.resource.hasValue() ? this.resource.value() : null));
  protected readonly addable = computed(() => {
    const data = this.current();
    if (!data) return [];
    const taken = new Set(data.items.map((i) => i.ensemble.id));
    return data.options.filter((o) => !taken.has(o.id));
  });

  protected readonly dialogOpen = signal(false);
  protected readonly removing = signal<Assignment | null>(null);
  protected readonly ensembleId = signal('');
  protected readonly date = signal('');
  protected readonly busy = signal(false);
  protected readonly valid = computed(() => !!this.date() && (this.removing() !== null || !!this.ensembleId()));

  protected startAdd(): void {
    this.removing.set(null);
    this.ensembleId.set('');
    this.date.set(today());
    this.dialogOpen.set(true);
  }

  protected startRemove(item: Assignment): void {
    this.removing.set(item);
    this.date.set(today());
    this.dialogOpen.set(true);
  }

  protected submit(): void {
    if (!this.valid() || this.busy()) return;
    const removing = this.removing();
    const body = removing ? { date: this.date(), add: [], remove: [removing.ensemble.id] } : { date: this.date(), add: [this.ensembleId()], remove: [] };
    void runDialogSave({ busy: this.busy, open: this.dialogOpen }, async () => {
      const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'changeEnsembles', { memberId: this.memberId() }), body, memberEnsemblesResponseSchema), {
        success: { key: removing ? 'members.ensembles.removed' : 'members.ensembles.added' },
      });
      if (done) {
        this.data.set(done.value);
        this.changed.emit();
      }
      return !!done;
    });
  }
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
