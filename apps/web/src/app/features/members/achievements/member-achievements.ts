import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { SessionStore } from '../../../core/auth/session.store';
import { CriminalRecordCard } from './criminal-record-card';
import { HonorsCard } from './honors-card';
import { OfficesCard } from './offices-card';
import { QualificationsCard } from './qualifications-card';

@Component({
  selector: 'vm-member-achievements',
  imports: [QualificationsCard, CriminalRecordCard, HonorsCard, OfficesCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-5' },
  templateUrl: './member-achievements.html',
})
export class MemberAchievements {
  private readonly session = inject(SessionStore);

  readonly memberId = input.required<string>();
  readonly canWrite = input(false);

  protected readonly criminalRecord = computed(() => this.session.can('member.criminal-record-read'));
}
