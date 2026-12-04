import { Inject, Injectable } from '@nestjs/common';
import {
  usernameProposal,
  type ConfirmAccountPermissionBody,
  type CreateIdpAccountBody,
  type CreateIdpAccountResponse,
  type LinkableAccountsResponse,
  type MemberAccountResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { mayOnMember } from '../access/member-visibility';
import { IdpTokenService } from '../auth/idp-token.service';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberAccessRepository } from '../members-core/member-access.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { AccountRepository } from './account.repository';
import { IdpRequestError } from './idp/identity-provider';
import { IdentityProviderService } from './idp/identity-provider.service';
import { MemberConsentsService } from './member-consents.service';
import { ACCOUNT_ACCESS_TYPE } from './privacy-texts';

@Injectable()
export class AccountService {
  constructor(
    @Inject(AccountRepository) private readonly repo: AccountRepository,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(MemberConsentsService) private readonly memberConsents: MemberConsentsService,
    @Inject(IdentityProviderService) private readonly idp: IdentityProviderService,
    @Inject(IdpTokenService) private readonly tokens: IdpTokenService,
    @Inject(MemberAccessRepository) private readonly memberAccess: MemberAccessRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async account(access: AccessContext, memberId: string): Promise<MemberAccountResponse> {
    const view = await this.repo.view(memberId);
    if (!view) throw ProblemException.notFound();
    const { member, user } = view;
    const permission = (await this.memberConsents.items(memberId)).find((c) => c.type.effects.includes('account-access'));
    const ensembleIds = (await this.memberAccess.activeEnsembleIds(memberId, this.scope.today())) ?? [];
    const state = user ? (user.status === 'blocked' ? 'blocked' : 'active') : member.idpInvitedAt ? 'pending' : 'none';
    return {
      state,
      permission: { granted: permission?.state === 'granted', decidedOn: permission?.decidedOn ?? null, form: permission?.form ?? null },
      account: user?.id
        ? { userId: user.id, name: user.name ?? '', email: user.email ?? null, lastLoginAt: user.lastLoginAt?.toISOString() ?? null, linkedAt: member.accountLinkedAt?.toISOString() ?? null }
        : null,
      pending: !user && member.idpInvitedAt ? { since: member.idpInvitedAt.toISOString(), username: member.idpUsername } : null,
      idp: this.idp.info(),
      proposal: { firstName: member.firstName, lastName: member.lastName, email: member.email, username: member.idpUsername ?? usernameProposal(member.firstName, member.lastName) },
      canWrite: mayOnMember(access, 'member.write', ensembleIds),
    };
  }

  async confirmPermission(access: AccessContext, userId: string, memberId: string, body: ConfirmAccountPermissionBody): Promise<MemberAccountResponse> {
    const typeId = await this.consents.ensureEffectType('account-access', ACCOUNT_ACCESS_TYPE.name, ACCOUNT_ACCESS_TYPE.text, this.scope.today());
    await this.memberConsents.record(memberId, userId, { consentTypeId: typeId, decision: 'granted', form: body.form, decidedOn: body.decidedOn, grantedBy: body.grantedBy });
    return this.account(access, memberId);
  }

  async createIdpAccount(access: AccessContext, sessionId: string, memberId: string, body: CreateIdpAccountBody): Promise<CreateIdpAccountResponse> {
    const current = await this.account(access, memberId);
    if (!current.permission.granted) throw ProblemException.conflict('account-permission-missing', 'Permission "account-access" missing');
    if (current.state === 'active' || current.state === 'blocked') throw ProblemException.conflict('already-linked');
    if (body.invite === 'email' && !current.proposal.email) throw ProblemException.validation([{ path: '/body/invite', code: 'invalid_value' }], 'No e-mail address for the invitation');
    const admin = this.idp.managedAdmin();
    let subject: string | null = null;
    let inviteLink: string | null = null;
    let inviteSent = false;
    if (admin) {
      if (!admin.invites.includes(body.invite)) throw ProblemException.validation([{ path: '/body/invite', code: 'invalid_value' }]);
      const token = await this.tokens.accessToken(sessionId);
      if (!token) throw ProblemException.conflict('idp-unavailable', 'No access token of the identity server in this session');
      try {
        const created = await admin.createUser(token, { username: body.username, firstName: current.proposal.firstName, lastName: current.proposal.lastName, email: current.proposal.email }, body.invite);
        subject = created.subject;
        inviteLink = created.inviteLink;
        inviteSent = created.inviteSent;
      } catch (error) {
        if (error instanceof IdpRequestError) throw error.status >= 500 ? new ProblemException(502, 'idp-unavailable', error.message) : new ProblemException(409, 'idp-rejected', error.message);
        throw error;
      }
    }
    await this.repo.markPending(memberId, { subject, username: body.username });
    this.audit.change({ field: 'account.pending', oldValue: null, newValue: body.username });
    return { account: await this.account(access, memberId), inviteLink, inviteSent: admin ? inviteSent : true };
  }

  async linkable(access: AccessContext): Promise<LinkableAccountsResponse> {
    return { items: await this.repo.linkableUsers(this.linkScope(access)) };
  }

  async link(access: AccessContext, memberId: string, userId: string): Promise<MemberAccountResponse> {
    if (!(await this.account(access, memberId)).permission.granted) throw ProblemException.conflict('account-permission-missing', 'Permission "account-access" missing');
    const result = await this.repo.link(memberId, userId, this.linkScope(access));
    if (result === 'not-found') throw ProblemException.validation([{ path: '/body/userId', code: 'invalid_value' }]);
    if (result === 'already-linked') throw ProblemException.conflict('already-linked');
    this.audit.change({ field: 'account.user', oldValue: null, newValue: userId });
    return this.account(access, memberId);
  }

  private linkScope(access: AccessContext): string[] | null {
    return access.isAdmin ? null : access.ensemblesWith('member.write');
  }

  async unlink(access: AccessContext, memberId: string): Promise<MemberAccountResponse> {
    const before = await this.repo.unlink(memberId);
    if (before) this.audit.change({ field: 'account.user', oldValue: before, newValue: null });
    return this.account(access, memberId);
  }

  async lock(access: AccessContext, memberId: string): Promise<MemberAccountResponse> {
    const result = await this.repo.lock(memberId);
    if (result === 'no-account') throw ProblemException.conflict('conflict', 'No account linked');
    if (result === 'last-admin') throw ProblemException.conflict('last-admin');
    if (result === 'locked') this.audit.change({ field: 'account.status', oldValue: 'active', newValue: 'blocked' });
    return this.account(access, memberId);
  }
}
