import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  APP_ROUTES,
  apiUrl,
  appPath,
  CONSENT_LIMITS,
  consentCodeResponseSchema,
  DEFAULT_APP_PATH,
  normalizeFormCode,
  verifyConsentCodeResponseSchema,
  type ConsentCodeResponse,
  type VerifyConsentCodeResponse,
} from '@vm-web/shared';
import { VmButton, VmField, VmFieldError, VmFieldLabel, VmInput, VmSwitch } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner } from '../../core/actions/action-runner';
import { ApiClient } from '../../core/api/api-client';
import { isApiProblem } from '../../core/api/api-problem';
import { SessionStore } from '../../core/auth/session.store';
import { BrandingStore } from '../../core/branding/branding.store';
import { ClubLogo } from '../../core/branding/club-logo';
import { LegalLinks } from '../../core/legal/legal-links';
import { PageProblem } from '../../shared/ui/page-problem';
import { FormProblems } from '../../shared/ui/form-problems';
import { NgIcon } from '@ng-icons/core';

type Decidable = Extract<ConsentCodeResponse, { state: 'anonymous' | 'self' }>;

@Component({
  selector: 'vm-consent-code-page',
  imports: [NgIcon, FormProblems, RouterLink, TranslocoPipe, VmButton, VmField, VmFieldError, VmFieldLabel, VmInput, VmSwitch, ClubLogo, LegalLinks, PageProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './consent-code-page.html',
})
export class ConsentCodePage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly router = inject(Router);
  private readonly session = inject(SessionStore);
  private readonly branding = inject(BrandingStore);

  readonly code = input<string>();

  protected readonly homePath = DEFAULT_APP_PATH;
  protected readonly privacyPath = APP_ROUTES.privacy;
  protected readonly maxGuardian = CONSENT_LIMITS.grantedBy;
  protected readonly clubName = computed(() => this.branding.clubName() ?? 'VM-Web');
  protected readonly typed = signal('');
  protected readonly codeProblem = signal<string | null>(null);
  private readonly codeInput = viewChild('codeInput', { read: ElementRef<HTMLInputElement> });
  protected readonly resolved = rxResource({
    params: () => this.code(),
    stream: ({ params }) => this.api.get(apiUrl('consentCode', 'resolve', { code: params }), consentCodeResponseSchema),
  });
  protected readonly data = computed(() => (this.resolved.hasValue() ? this.resolved.value() : null));
  protected readonly decidable = computed<Decidable | null>(() => {
    const data = this.data();
    return data && (data.state === 'anonymous' || data.state === 'self') ? data : null;
  });

  protected readonly birthDate = signal('');
  protected readonly verified = signal<VerifyConsentCodeResponse | null>(null);
  protected readonly mismatch = signal(false);
  protected readonly choices = signal<Record<string, boolean>>({});
  protected readonly grantedBy = signal('');
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly canDecide = computed(() => this.data()?.state === 'self' || this.verified() !== null);
  protected readonly needsGuardian = computed(() => {
    const data = this.data();
    return data?.state === 'self' ? data.needsGuardian : (this.verified()?.needsGuardian ?? false);
  });
  protected readonly canSubmit = computed(() => this.canDecide() && (!this.needsGuardian() || !!this.grantedBy().trim()));

  constructor() {
    effect(() => {
      const data = this.data();
      if (data?.state === 'quick-entry') void this.router.navigate([APP_ROUTES.members.taskForms], { queryParams: { code: data.code }, replaceUrl: true });
      if (data?.state === 'self') this.choices.set(Object.fromEntries(data.types.map((t) => [t.id, t.current === 'granted'])));
    });
  }

  protected open(): void {
    const code = normalizeFormCode(this.typed());
    if (code) {
      void this.router.navigateByUrl(appPath(APP_ROUTES.consentCodeForm, { code }));
      return;
    }
    this.codeProblem.set(this.typed().trim() ? 'consent.codeInvalid' : 'validation.required');
    this.codeInput()?.nativeElement.focus();
  }

  protected toggle(typeId: string, on: boolean): void {
    this.choices.update((c) => ({ ...c, [typeId]: on }));
  }

  protected async verify(): Promise<void> {
    const code = this.code();
    if (!code || !this.birthDate() || this.busy()) return;
    this.mismatch.set(false);
    const done = await this.actions.run(() => firstValueFrom(this.api.post(apiUrl('consentCode', 'verify', { code }), { birthDate: this.birthDate() }, verifyConsentCodeResponseSchema)), {
      busy: this.busy,
      onProblem: (problem) => {
        if (isApiProblem(problem) && problem.code === 'form-code-mismatch') {
          this.mismatch.set(true);
          return true;
        }
        if (isApiProblem(problem) && problem.code === 'form-code-locked') this.resolved.reload();
        return false;
      },
    });
    if (!done) return;
    this.verified.set(done.value);
    this.choices.set(Object.fromEntries(done.value.types.map((t) => [t.id, t.current === 'granted'])));
  }

  protected async submit(): Promise<void> {
    const data = this.decidable();
    if (!data || !this.canSubmit() || this.busy()) return;
    const body = {
      token: this.verified()?.token ?? null,
      decisions: data.types.map((t) => ({ consentTypeId: t.id, decision: this.choices()[t.id] ? 'granted' : 'revoked' })),
      grantedBy: this.needsGuardian() ? this.grantedBy().trim() : null,
    };
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('consentCode', 'submit', { code: data.code }), body), { busy: this.busy });
    if (done) this.done.set(true);
  }

  protected logout(): void {
    void this.session.logout();
  }
}
