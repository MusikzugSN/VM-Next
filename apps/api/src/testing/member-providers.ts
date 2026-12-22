import { APP_INTERCEPTOR } from '@nestjs/core';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { ChecksRepository } from '../checks/checks.repository';
import { ChecksService } from '../checks/checks.service';
import { CheckSettingsRepository } from '../member-settings/check-settings.repository';
import { CheckSettingsService } from '../member-settings/check-settings.service';
import { MemberNumberRepository } from '../member-settings/member-number.repository';
import { MemberNumberService } from '../member-settings/member-number.service';
import { RulesRepository } from '../member-settings/rules.repository';
import { RulesService } from '../member-settings/rules.service';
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
import { ActiveMembersRepository } from '../member-settings/active-members.repository';
import { ConsentTypesService } from '../member-settings/consent-types.service';
import { RetentionRepository } from '../member-settings/retention.repository';
import { RetentionService } from '../member-settings/retention.service';
import { IdpActionService } from '../auth/idp-action.service';
import { OIDC_CLIENT, type IdentityClaims, type IOidcClient } from '../auth/oidc.client';
import { USERS_REPOSITORY, UsersRepository } from '../auth/users.repository';
import { MemberLinkRepository } from '../auth/member-link.repository';
import { AccountRepository } from '../privacy/account.repository';
import { AccountService } from '../privacy/account.service';
import { ArchiveRepository } from '../privacy/archive.repository';
import { ArchiveService } from '../privacy/archive.service';
import { AuditViewRepository } from '../privacy/audit-view.repository';
import { AuditViewService } from '../privacy/audit-view.service';
import { ChangeRequestsRepository } from '../privacy/change-requests.repository';
import { ChangeRequestsService } from '../privacy/change-requests.service';
import { DataExportRepository } from '../privacy/data-export.repository';
import { DataExportService } from '../privacy/data-export.service';
import type { FetchLike } from '../privacy/idp/identity-provider';
import { IDP_FETCH, IdentityProviderService } from '../privacy/idp/identity-provider.service';
import { MaintenanceService } from '../maintenance/maintenance.service';
import { MeMemberService } from '../privacy/me-member.service';
import { MemberConsentsService } from '../privacy/member-consents.service';
import { PrivacyMaintenanceService } from '../privacy/privacy-maintenance.service';
import { PrivacyRepository } from '../privacy/privacy.repository';
import { VisibilityRepository } from '../privacy/visibility.repository';
import { JoinSettingsRepository } from '../member-settings/join-settings.repository';
import { JoinSettingsService } from '../member-settings/join-settings.service';
import { MAIL_TRANSPORT, MailService } from '../mail/mail.service';
import { ApplicationsRepository } from '../join/applications.repository';
import { ApplicationsService } from '../join/applications.service';
import { JoinService } from '../join/join.service';
import { MemberFieldsRepository } from '../member-settings/member-fields.repository';
import { MemberFieldsService } from '../member-settings/member-fields.service';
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
  ApplicationsRepository,
  MaintenanceService,
  ChangeRequestsService,
  ChangeRequestsRepository,
  PrivacyRepository,
  VisibilityRepository,
  HonorsService,
  HonorsRepository,
  HonorRulesService,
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
  RulesService,
  RulesRepository,
  MemberNumberService,
  MemberNumberRepository,
  CheckSettingsService,
  CheckSettingsRepository,
  ConsentTypesService,
  ActiveMembersRepository,
  RetentionService,
  RetentionRepository,
  JoinSettingsService,
  JoinSettingsRepository,
  MemberFieldsService,
  MemberFieldsRepository,
  MailService,
  { provide: MAIL_TRANSPORT, useValue: null },
  MemberScopeService,
  MemberAccessRepository,
  AuditRecorder,
  AuditRepository,
  { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
];

export class FakeOidcClient implements IOidcClient {
  claims: IdentityClaims | null = null;
  private counter = 0;

  async createLoginRequest() {
    const n = ++this.counter;
    return { url: `https://idp.test/authorize?state=state-${n}`, state: `state-${n}`, nonce: `nonce-${n}`, codeVerifier: `verifier-${n}` };
  }

  async completeLogin(): Promise<IdentityClaims> {
    if (!this.claims) throw new Error('identity server not reachable');
    return this.claims;
  }

  async endSessionUrl() {
    return null;
  }
}

export function privacyTestProviders(fetcher: FetchLike) {
  return [
    ...MEMBER_TEST_PROVIDERS,
    { provide: IDP_FETCH, useValue: fetcher },
    { provide: OIDC_CLIENT, useClass: FakeOidcClient },
    { provide: USERS_REPOSITORY, useClass: UsersRepository },
    IdpActionService,
    IdentityProviderService,
    MemberLinkRepository,
    AccountRepository,
    AccountService,
    MemberConsentsService,
    ArchiveRepository,
    ArchiveService,
    AuditViewRepository,
    AuditViewService,
    DataExportRepository,
    DataExportService,
    MeMemberService,
    PrivacyMaintenanceService,
    JoinService,
    ApplicationsService,
  ];
}

export function registerMemberResolver(t: TestApp): void {
  const access = t.app.get(MemberAccessRepository);
  const scope = t.app.get(MemberScopeService);
  t.app.get(EnsembleResolvers).registerMemberEnsembles((memberId) => access.activeEnsembleIds(memberId, scope.today()));
}
