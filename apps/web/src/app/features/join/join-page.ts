import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ageOn, APP_ROUTES, apiUrl, DEFAULT_APP_PATH, joinFormResponseSchema, MEMBER_GENDERS, type JoinFormResponse } from '@vm-web/shared';
import { VmButton, VmCard, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect } from '@vm-web/ui';

import { ActionRunner } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { isApiProblem } from '../../core/api/api-problem';
import { BrandingStore } from '../../core/branding/branding.store';
import { ClubLogo } from '../../core/branding/club-logo';
import { SectionProblem } from '../../shared/ui/section-problem';
import { LegalLinks } from '../../core/legal/legal-links';
import { RequiredHint } from '../../shared/ui/required-hint';
import { FormProblems } from '../../shared/ui/form-problems';
import { NgIcon } from '@ng-icons/core';

type Person = Record<'firstName' | 'lastName' | 'birthDate' | 'email' | 'phone' | 'street' | 'postalCode' | 'city' | 'instrument' | 'gender', string>;
type Guardian = Record<'firstName' | 'lastName' | 'phone' | 'email', string>;

@Component({
  selector: 'vm-join-page',
  imports: [SectionProblem, NgIcon, FormProblems, RequiredHint, RouterLink, TranslocoPipe, DecimalPipe, VmButton, VmCard, VmCheckbox, VmField, VmFieldError, VmFieldLabel, VmInput, VmSelect, ClubLogo, LegalLinks],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './join-page.html',
})
export class JoinPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly branding = inject(BrandingStore);

  protected readonly homePath = DEFAULT_APP_PATH;
  protected readonly imprint = computed(() => this.branding.branding()?.imprint ?? null);
  protected readonly privacyPath = APP_ROUTES.privacy;
  protected readonly genders = MEMBER_GENDERS;
  protected readonly form = rxResource({ stream: () => this.api.get(apiUrl('join', 'form'), joinFormResponseSchema) });
  protected readonly closed = computed(() => {
    const error = this.form.error();
    return isApiProblem(error) && error.status === 404;
  });
  protected readonly clubName = computed(() => (this.form.hasValue() ? this.form.value().clubName : (this.branding.clubName() ?? 'VM-Web')));
  protected readonly person = signal<Person>({ firstName: '', lastName: '', birthDate: '', email: '', phone: '', street: '', postalCode: '', city: '', instrument: '', gender: '' });
  protected readonly guardian = signal<Guardian>({ firstName: '', lastName: '', phone: '', email: '' });
  protected readonly guardianAgrees = signal(false);
  protected readonly modelKey = signal<string | null>(null);
  protected readonly consents = signal<Record<string, boolean>>({});
  protected readonly statuteAccepted = signal(false);
  protected readonly website = signal('');
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly minor = computed(() => {
    const birthDate = this.person().birthDate;
    return this.form.hasValue() && !!birthDate && ageOn(birthDate, this.form.value().today) < this.form.value().guardianAge;
  });
  protected readonly canSubmit = computed(() => {
    const p = this.person();
    if (!this.form.hasValue()) return false;
    const f = this.form.value();
    const required = (mode: string, ...values: string[]) => mode !== 'required' || values.every((v) => !!v.trim());
    return (
      !!p.firstName.trim() &&
      !!p.lastName.trim() &&
      !!p.birthDate &&
      !!p.email.trim() &&
      required(f.fields.address, p.street, p.postalCode, p.city) &&
      required(f.fields.phone, p.phone) &&
      required(f.fields.gender, p.gender) &&
      required(f.fields.instrument, p.instrument) &&
      (!f.models.length || !!this.modelKey()) &&
      (!this.minor() || (!!this.guardian().firstName.trim() && !!this.guardian().lastName.trim() && this.guardianAgrees())) &&
      this.statuteAccepted()
    );
  });

  protected setPerson(key: keyof Person, value: string): void {
    this.person.update((p) => ({ ...p, [key]: value }));
  }

  protected setGuardian(key: keyof Guardian, value: string): void {
    this.guardian.update((g) => ({ ...g, [key]: value }));
  }

  protected setConsent(id: string, granted: boolean): void {
    this.consents.update((c) => ({ ...c, [id]: granted }));
  }

  protected fee(cents: number | null): number | null {
    return cents === null ? null : cents / 100;
  }

  protected async submit(form: JoinFormResponse): Promise<void> {
    if (!this.canSubmit() || this.busy()) return;
    const p = this.person();
    const g = this.guardian();
    const orNull = (value: string) => value.trim() || null;
    const body = {
      firstName: p.firstName.trim(),
      lastName: p.lastName.trim(),
      birthDate: p.birthDate,
      email: p.email.trim(),
      gender: p.gender || null,
      phone: orNull(p.phone),
      street: orNull(p.street),
      postalCode: orNull(p.postalCode),
      city: orNull(p.city),
      instrument: orNull(p.instrument),
      modelKey: form.models.length ? this.modelKey() : null,
      consents: form.consents.map((c) => ({ consentTypeId: c.id, granted: !!this.consents()[c.id] })),
      guardian: this.minor() ? { firstName: g.firstName.trim(), lastName: g.lastName.trim(), phone: orNull(g.phone), email: orNull(g.email), agrees: true } : null,
      statuteAccepted: true,
      website: this.website(),
    };
    this.errors.set({});
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('join', 'submit'), body), {
      busy: this.busy,
      onProblem: (problem) => {
        if (isApiProblem(problem) && problem.code === 'validation-failed') {
          this.errors.set(problem.fieldErrors());
          return false;
        }
        return false;
      },
    });
    if (done) this.sent.set(true);
  }
}
