import { APP_INTERCEPTOR } from '@nestjs/core';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { ChecksRepository } from '../checks/checks.repository';
import { ChecksService } from '../checks/checks.service';
import { CheckSettingsRepository } from '../member-settings/check-settings.repository';
import { CheckSettingsService } from '../member-settings/check-settings.service';
import { MemberNumberRepository } from '../member-settings/member-number.repository';
import { MemberNumberService } from '../member-settings/member-number.service';
import { StatuteRepository } from '../member-settings/statute.repository';
import { StatuteService } from '../member-settings/statute.service';
import { MemberRecordsRepository } from '../members/member-records.repository';
import { MemberRecordsService } from '../members/member-records.service';
import { MemberStatusService } from '../members/member-status.service';
import { MembersRepository } from '../members/members.repository';
import { MembersService } from '../members/members.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { AuditInterceptor } from '../members-core/audit/audit.interceptor';
import { AuditRepository } from '../members-core/audit/audit.repository';
import { MemberAccessRepository } from '../members-core/member-access.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MembershipsRepository } from '../memberships/memberships.repository';
import { MembershipsService } from '../memberships/memberships.service';
import type { TestApp } from './test-app';

export const MEMBER_TEST_PROVIDERS = [
  MembersService,
  MembersRepository,
  MemberRecordsService,
  MemberRecordsRepository,
  MemberStatusService,
  MembershipsService,
  MembershipsRepository,
  ChecksService,
  ChecksRepository,
  StatuteService,
  StatuteRepository,
  MemberNumberService,
  MemberNumberRepository,
  CheckSettingsService,
  CheckSettingsRepository,
  MemberScopeService,
  MemberAccessRepository,
  AuditRecorder,
  AuditRepository,
  { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
];

export function registerMemberResolver(t: TestApp): void {
  const access = t.app.get(MemberAccessRepository);
  const scope = t.app.get(MemberScopeService);
  t.app.get(EnsembleResolvers).registerMemberEnsembles((memberId) => access.activeEnsembleIds(memberId, scope.today()));
}
