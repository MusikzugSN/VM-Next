import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl, DEFAULT_APP_PATH, joinConfirmResponseSchema } from '@vm-web/shared';

import { ApiClient } from '../../core/api/api-client';
import { BrandingStore } from '../../core/branding/branding.store';
import { ClubLogo } from '../../core/branding/club-logo';
import { LegalLinks } from '../../core/legal/legal-links';

@Component({
  selector: 'vm-join-confirm-page',
  imports: [RouterLink, TranslocoPipe, ClubLogo, LegalLinks],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './join-confirm-page.html',
})
export class JoinConfirmPage {
  private readonly api = inject(ApiClient);
  protected readonly branding = inject(BrandingStore);

  readonly token = input.required<string>();

  protected readonly homePath = DEFAULT_APP_PATH;
  protected readonly result = rxResource({
    params: () => this.token(),
    stream: ({ params }) => this.api.post(apiUrl('join', 'confirm'), { token: params }, joinConfirmResponseSchema),
  });
}
