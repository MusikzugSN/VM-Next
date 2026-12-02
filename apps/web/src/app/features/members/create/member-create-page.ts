import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert, lucideX } from '@ng-icons/lucide';
import { APP_ROUTES, apiUrl, appPath, createdResponseSchema, duplicateCheckResponseSchema, isMinorOn, memberCreateFormResponseSchema, memberFieldsResponseSchema, type CreateMemberBody } from '@vm-web/shared';
import { VmButton, VmCard, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmSelect } from '@vm-web/ui';
import { of } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { fieldProblemHandler } from '../../../core/actions/field-problem-handler';
import { ApiClient } from '../../../core/api/api-client';
import { debounced } from '../../../core/util/debounced';
import { focusFirstInvalid } from '../../../core/util/focus-invalid';
import { PageProblem } from '../../../shared/ui/page-problem';
import { GuardianDialog, type GuardianChoice } from '../ui/guardian-dialog';
import { JoinMembershipDialog, type GroupChoice } from '../ui/join-membership-dialog';
import { limitBreachesOf } from '../ui/limit-problem';
import { ModelFee } from '../ui/model-fee';
import { emptyDraft, fieldsOf, type MemberDraft } from '../ui/member-draft';
import { MemberFields } from '../ui/member-fields';
import { valuesFromRaw, type CustomFieldRaw } from '../ui/custom-field-draft';
import { CustomFieldInputs } from '../ui/custom-field-inputs';

@Component({
  selector: 'vm-member-create-page',
  imports: [RouterLink, TranslocoPipe, NgIcon, DatePipe, VmButton, VmCard, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmIconButton, VmSelect, PageProblem, MemberFields, CustomFieldInputs, GuardianDialog, JoinMembershipDialog, ModelFee],
  viewProviders: [provideIcons({ lucideTriangleAlert, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './member-create-page.html',
})
export class MemberCreatePage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly focusInvalid = focusFirstInvalid();

  protected readonly listPath = APP_ROUTES.members.root;
  protected readonly form = rxResource({ stream: () => this.api.get(apiUrl('members', 'createForm'), memberCreateFormResponseSchema) });

  protected readonly draft = signal<MemberDraft>(emptyDraft());
  protected readonly customFieldDefs = rxResource({ stream: () => this.api.get(apiUrl('memberSettings', 'fields'), memberFieldsResponseSchema) });
  protected readonly customFields = computed(() => (this.customFieldDefs.hasValue() ? this.customFieldDefs.value().items : []));
  protected readonly customRaw = signal<CustomFieldRaw>({});
  protected readonly customErrors = computed(() =>
    Object.fromEntries(
      Object.entries(this.errors())
        .filter(([key]) => key.startsWith('customFields/'))
        .map(([key, code]) => [key.slice('customFields/'.length), code]),
    ),
  );
  protected readonly ensembleIds = signal<ReadonlySet<string>>(new Set());
  protected readonly statusKey = signal('');
  protected readonly guardians = signal<readonly GuardianChoice[]>([]);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly addingGuardian = signal(false);
  protected readonly membershipMode = signal<'new' | 'join'>('new');
  protected readonly modelKey = signal('');
  protected readonly joinChoice = signal<GroupChoice | null>(null);
  protected readonly choosingMembership = signal(false);
  protected readonly membershipFull = signal(false);
  protected readonly chosenModel = computed(() => (this.form.hasValue() ? (this.form.value().models.find((m) => m.key === this.modelKey()) ?? null) : null));

  protected readonly today = computed(() => (this.form.hasValue() ? this.form.value().today : ''));
  protected readonly isMinor = computed(() => !!this.today() && isMinorOn(this.draft().birthDate || null, this.today()));
  protected readonly guardianIds = computed(() => this.guardians().flatMap((g) => (g.input.kind === 'member' ? [g.input.memberId] : [])));

  private readonly nameKey = debounced(computed(() => {
    const d = this.draft();
    return d.firstName.trim() && d.lastName.trim() ? { firstName: d.firstName.trim(), lastName: d.lastName.trim(), birthDate: d.birthDate || undefined } : null;
  }), 400);
  protected readonly duplicates = rxResource({
    params: () => this.nameKey(),
    stream: ({ params }) => (params ? this.api.get(apiUrl('members', 'duplicateCheck'), duplicateCheckResponseSchema, params) : of({ items: [] })),
  });

  constructor() {
    effect(() => {
      if (!this.form.hasValue()) return;
      const form = this.form.value();
      untracked(() => {
        this.draft.update((d) => (d.entryDate ? d : { ...d, entryDate: form.today }));
        if (!this.statusKey()) this.statusKey.set(form.defaultStatusKey);
        if (!this.modelKey()) this.modelKey.set(form.defaultModelKey ?? '');
        if (form.ensembles.length === 1 && this.ensembleIds().size === 0) this.ensembleIds.set(new Set([form.ensembles[0].id]));
      });
    });
  }

  protected memberLink(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected toggleEnsemble(id: string, checked: boolean): void {
    this.ensembleIds.update((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  protected readonly addGuardian = async (choice: GuardianChoice): Promise<boolean> => {
    this.guardians.update((list) => [...list, choice]);
    this.errors.update((e) => Object.fromEntries(Object.entries(e).filter(([field]) => field !== 'guardians')));
    return true;
  };

  protected removeGuardian(index: number): void {
    this.guardians.update((list) => list.filter((_, i) => i !== index));
  }

  protected setMode(mode: 'new' | 'join'): void {
    this.membershipMode.set(mode);
    this.membershipFull.set(false);
    if (mode === 'join' && !this.joinChoice()) this.choosingMembership.set(true);
  }

  protected pickMembership(choice: GroupChoice): void {
    this.joinChoice.set(choice);
    this.membershipFull.set(false);
  }

  protected useNew(): void {
    this.membershipMode.set('new');
    this.membershipFull.set(false);
  }

  private membershipBody(): CreateMemberBody['membership'] {
    const choice = this.joinChoice();
    if (this.membershipMode() === 'join') return choice ? { kind: 'join', membershipId: choice.membershipId } : null;
    return this.modelKey() ? { kind: 'new', modelKey: this.modelKey() } : null;
  }

  private onProblem(error: unknown): boolean {
    if (limitBreachesOf(error)) {
      this.membershipFull.set(true);
      return true;
    }
    return this.fieldErrors(error) === true;
  }

  private readonly fieldErrors = fieldProblemHandler(this.errors, () => this.focusInvalid(this.host.nativeElement));

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.errors.set({});
    this.membershipFull.set(false);
    const custom = valuesFromRaw(this.customFields(), this.customRaw());
    if (Object.keys(custom.errors).length) {
      this.errors.set(Object.fromEntries(Object.entries(custom.errors).map(([id, code]) => [`customFields/${id}`, code])));
      return;
    }
    const body: CreateMemberBody = {
      ...fieldsOf(this.draft()),
      ensembleIds: [...this.ensembleIds()],
      statusKey: this.statusKey(),
      guardians: this.guardians().map((g) => g.input),
      membership: this.membershipBody(),
      customFields: custom.values,
    };
    const done = await this.actions.runOnce(() => this.api.post(apiUrl('members', 'create'), body, createdResponseSchema), {
      busy: this.busy,
      success: { key: 'members.create.created', params: { name: `${body.firstName} ${body.lastName}` } },
      onProblem: (error) => this.onProblem(error),
    });
    if (done) void this.router.navigateByUrl(this.memberLink(done.value.id));
  }
}
