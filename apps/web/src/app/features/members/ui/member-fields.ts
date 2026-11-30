import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { MEMBER_GENDERS, MEMBER_LIMITS } from '@vm-web/shared';
import { VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import type { MemberDraft, MemberDraftKey } from './member-draft';

@Component({
  selector: 'vm-member-fields',
  imports: [TranslocoPipe, VmCard, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  templateUrl: './member-fields.html',
})
export class MemberFields {
  readonly draft = model.required<MemberDraft>();
  readonly errors = input<Record<string, string>>({});
  readonly readonly = input(false);
  readonly idPrefix = input('mf');

  protected readonly genders = MEMBER_GENDERS;
  protected readonly limits = MEMBER_LIMITS;

  protected set(key: MemberDraftKey, value: string): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected error(key: MemberDraftKey): string | null {
    return this.errors()[key] ?? null;
  }

  protected id(key: string): string {
    return `${this.idPrefix()}-${key}`;
  }
}
