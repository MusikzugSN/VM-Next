import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, archiveResponseSchema, type ArchiveResponse } from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmTable } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SectionProblem } from '../../../shared/ui/section-problem';

type Item = ArchiveResponse['items'][number];
const SOON_DAYS = 90;

@Component({
  selector: 'vm-archive-page',
  imports: [TranslocoPipe, DatePipe, RouterLink, VmBadge, VmButton, VmCard, VmCheckbox, VmTable, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './archive-page.html',
})
export class ArchivePage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  protected readonly soonDays = SOON_DAYS;
  protected readonly settingsPath = APP_ROUTES.members.settings;
  protected readonly soonOnly = signal(false);
  protected readonly archive = rxResource({
    params: () => (this.soonOnly() ? { reducesWithinDays: SOON_DAYS } : {}),
    stream: ({ params }) => this.api.get(apiUrl('memberArchive', 'list'), archiveResponseSchema, params),
  });

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected async reduce(item: Item): Promise<void> {
    if (!(await this.confirm.confirm('members.archive.reduceTitle', 'members.archive.reduceText', { name: item.name }, 'members.archive.reduce'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('memberArchive', 'reduceNow', { memberId: item.id })), {
      success: { key: 'members.archive.reduced', params: { name: item.name } },
    });
    if (done) this.archive.reload();
  }
}
