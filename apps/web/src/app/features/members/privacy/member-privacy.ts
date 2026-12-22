import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { apiUrl } from '@vm-web/shared';
import { VmCard } from '@vm-web/ui';

import { AccountCard } from './account-card';
import { ConsentsCard } from './consents-card';
import { MemberChangesCard } from './member-changes-card';
import { DownloadMenu } from '../../../shared/ui/download-menu';

@Component({
  selector: 'vm-member-privacy',
  imports: [DownloadMenu, TranslocoPipe, VmCard, ConsentsCard, AccountCard, MemberChangesCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './member-privacy.html',
})
export class MemberPrivacy {
  readonly memberId = input.required<string>();
  readonly name = input('');
  readonly canWrite = input(false);
  readonly changed = output<void>();

  protected exportUrl(format: 'pdf' | 'json'): string {
    return `${apiUrl('members', 'dataExport', { memberId: this.memberId() })}?format=${format}`;
  }
}
