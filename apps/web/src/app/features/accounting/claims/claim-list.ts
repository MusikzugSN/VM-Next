import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { appPath, type AppPath, type ClaimRow } from '@vm-web/shared';
import { VmCard, VmTable } from '@vm-web/ui';

import { ViewportService } from '../../../core/layout/viewport';
import { EuroPipe } from '../ui/euro.pipe';
import { ClaimStatusBadge } from './claim-status-badge';

@Component({
  selector: 'vm-claim-list',
  imports: [DatePipe, RouterLink, TranslocoPipe, VmCard, VmTable, EuroPipe, ClaimStatusBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  templateUrl: './claim-list.html',
})
export class ClaimList {
  readonly claims = input.required<readonly ClaimRow[]>();
  readonly path = input.required<AppPath>();
  readonly showPerson = input(false);

  protected readonly viewport = inject(ViewportService);

  protected link(claim: ClaimRow): string {
    return appPath(this.path(), { claimId: claim.id });
  }

  protected target(claim: ClaimRow): string {
    return [claim.project, claim.ensemble.name].filter(Boolean).join(' · ');
  }
}
