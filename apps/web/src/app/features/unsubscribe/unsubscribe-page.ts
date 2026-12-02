import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, DEFAULT_APP_PATH, unsubscribeResponseSchema } from '@vm-web/shared';
import { VmButton } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ApiClient } from '../../core/api/api-client';
import { isApiProblem } from '../../core/api/api-problem';
import { BrandingStore } from '../../core/branding/branding.store';
import { ClubLogo } from '../../core/branding/club-logo';
import { LegalLinks } from '../../core/legal/legal-links';

type State = 'ask' | 'busy' | 'done' | 'invalid' | 'failed';

@Component({
  selector: 'vm-unsubscribe-page',
  imports: [RouterLink, TranslocoPipe, DatePipe, VmButton, ClubLogo, LegalLinks],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './unsubscribe-page.html',
})
export class UnsubscribePage {
  private readonly api = inject(ApiClient);
  protected readonly branding = inject(BrandingStore);

  readonly token = input.required<string>();

  protected readonly homePath = DEFAULT_APP_PATH;
  protected readonly state = signal<State>('ask');
  protected readonly unsubscribedOn = signal<string | null>(null);
  protected readonly problemCode = signal<string | null>(null);

  protected async unsubscribe(): Promise<void> {
    this.state.set('busy');
    try {
      const result = await firstValueFrom(this.api.post(apiUrl('mailing', 'unsubscribe'), { token: this.token() }, unsubscribeResponseSchema));
      this.unsubscribedOn.set(result.unsubscribedOn);
      this.state.set('done');
    } catch (error) {
      const code = isApiProblem(error) ? error.code : null;
      this.problemCode.set(code);
      this.state.set(code === 'not-found' || code === 'validation-failed' ? 'invalid' : 'failed');
    }
  }
}
