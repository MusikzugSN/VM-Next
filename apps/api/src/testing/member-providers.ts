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
import { HonorsRepository } from '../honors/honors.repository';
import { HonorsService } from '../honors/honors.service';
import { HonorRulesRepository } from '../member-settings/honor-rules.repository';
import { HonorRulesService } from '../member-settings/honor-rules.service';
import { QualificationTypesRepository } from '../member-settings/qualification-types.repository';
import { QualificationTypesService } from '../member-settings/qualification-types.service';
import { MemberAchievementsRepository } from '../members/member-achievements.repository';
import { MemberAchievementsService } from '../members/member-achievements.service';
import { ConsentGate } from '../members-core/consents/consent-gate.service';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { DocumentService } from '../members-core/documents/document.service';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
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
  HonorsService,
  HonorsRepository,
  HonorRulesService,
  HonorRulesRepository,
  QualificationTypesService,
  QualificationTypesRepository,
  MemberAchievementsService,
  MemberAchievementsRepository,
  HonorFactsRepository,
  ConsentGate,
  ConsentRepository,
  DocumentService,
  ClubSettingsRepository,
  { provide: FILE_STORAGE, useValue: {} },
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
