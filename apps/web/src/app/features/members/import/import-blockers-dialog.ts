import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon } from '@ng-icons/core';
import { APP_ROUTES, apiUrl, appPath, importRollbackBlockersResponseSchema } from '@vm-web/shared';
import { VmButton } from '@vm-web/ui';

import { ApiClient } from '../../../core/api/api-client';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { FormDialog } from '../../../shared/ui/form-dialog';

@Component({
  selector: 'vm-import-blockers-dialog',
  imports: [FormDialog, NgIcon, PluralPipe, RouterLink, TranslocoPipe, VmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './import-blockers-dialog.html',
})
export class ImportBlockersDialog {
  private readonly api = inject(ApiClient);

  readonly runId = input.required<string>();
  readonly open = model(false);

  protected readonly blockers = rxResource({
    params: () => (this.open() ? this.runId() : undefined),
    stream: ({ params }) => this.api.get(apiUrl('memberImport', 'rollbackBlockers', { runId: params }), importRollbackBlockersResponseSchema),
  });

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }
}
