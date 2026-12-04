import { Global, Inject, Module, OnModuleInit } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { EnsembleResolvers } from '../access/ensemble-resolvers';
import { AuditRecorder } from './audit/audit-recorder';
import { AuditInterceptor } from './audit/audit.interceptor';
import { AuditRepository } from './audit/audit.repository';
import { ConsentGate } from './consents/consent-gate.service';
import { ConsentRepository } from './consents/consent.repository';
import { DocumentService } from './documents/document.service';
import { HonorFactsRepository } from './honor-facts.repository';
import { MemberAccessRepository } from './member-access.repository';
import { MemberScopeService } from './member-scope.service';

@Global()
@Module({
  providers: [
    MemberScopeService,
    MemberAccessRepository,
    AuditRecorder,
    AuditRepository,
    ConsentRepository,
    ConsentGate,
    DocumentService,
    HonorFactsRepository,
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [MemberScopeService, AuditRecorder, AuditRepository, MemberAccessRepository, ConsentGate, ConsentRepository, DocumentService, HonorFactsRepository],
})
export class MembersCoreModule implements OnModuleInit {
  constructor(
    @Inject(EnsembleResolvers) private readonly resolvers: EnsembleResolvers,
    @Inject(MemberAccessRepository) private readonly access: MemberAccessRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
  ) {}

  onModuleInit(): void {
    this.resolvers.registerMemberEnsembles((memberId) => this.access.activeEnsembleIds(memberId, this.scope.today()));
  }
}
