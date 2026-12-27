import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  usernameProposal,
  type ConfirmAccountPermissionBody,
  type CreateIdpAccountBody,
  type IdpAccountResult,
  type IdpInviteResponse,
  type LinkableAccountsResponse,
  type MemberAccountResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { mayOnMember } from '../access/member-visibility';
import type { RequestAuth } from '../access/decorators';
import type { IdpAccountAction } from '../access/session.store';
import { IdpActionService } from '../auth/idp-action.service';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberAccessRepository } from '../members-core/member-access.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { AccountRepository } from './account.repository';
import { IdpRequestError, type CreatedIdpUser } from './idp/identity-provider';
import { IdentityProviderService } from './idp/identity-provider.service';
import { MemberConsentsService } from './member-consents.service';
import { ACCOUNT_AUDIT_BLOCK } from './privacy-audit-blocks';
import { ACCOUNT_ACCESS_TYPE } from './privacy-texts';
import { describeError } from '../common/logging/describe-error';

const INVITE_LINK_TTL_SECONDS = 600;
const inviteKey = (userId: string, memberId: string) => `idp-invite:${userId}:${memberId}`;

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @Inject(AccountRepository) private readonly repo: AccountRepository,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(MemberConsentsService) private readonly memberConsents: MemberConsentsService,
    @Inject(IdentityProviderService) private readonly idp: IdentityProviderService,
    @Inject(IdpActionService) private readonly actions: IdpActionService,
    @Inject(CACHE_SERVICE) private readonly cache: ICacheService,
    @Inject(MemberAccessRepository) private readonly memberAccess: MemberAccessRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {
    this.actions.onAccount((auth, action, accessToken) => this.createIdpAccount(auth, action, accessToken));
  }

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

  async startIdpAccount(access: AccessContext, sessionId: string, userId: string, memberId: string, body: CreateIdpAccountBody): Promise<{ redirect: string; state: string }> {
    const admin = this.idp.managedAdmin();
    if (!admin) throw ProblemException.conflict('conflict', 'This identity server has no admin API');
    await this.assertCreatable(access, memberId, body);
    if (!admin.invites.includes(body.invite)) throw ProblemException.validation([{ path: '/body/invite', code: 'invalid_value' }]);
    return this.actions.start(sessionId, { userId, memberId, username: body.username, invite: body.invite }).catch((error: unknown) => {
      throw new ProblemException(502, 'idp-unavailable', error instanceof Error ? error.message : String(error));
    });
  }

  async markInvited(access: AccessContext, memberId: string, body: CreateIdpAccountBody): Promise<MemberAccountResponse> {
    if (this.idp.managedAdmin()) throw ProblemException.conflict('conflict', 'Accounts of this identity server are created with start-idp-account');
    await this.assertCreatable(access, memberId, body);
    await this.repo.markPending(memberId, { subject: null, username: body.username });
    this.audit.change({ field: 'account.pending', oldValue: null, newValue: body.username });
    return this.account(access, memberId);
  }

  async takeInvite(userId: string, memberId: string): Promise<IdpInviteResponse> {
    const key = inviteKey(userId, memberId);
    const inviteLink = (await this.cache.get<string>(key)) ?? null;
    if (inviteLink) await this.cache.delete(key);
    return { inviteLink };
  }

  private async createIdpAccount({ access, user }: RequestAuth, action: IdpAccountAction, accessToken: string): Promise<IdpAccountResult> {
    const { memberId, username, invite } = action;
    const admin = this.idp.managedAdmin();
    const current = await this.assertCreatable(access, memberId, action).catch((error: unknown) => {
      if (error instanceof ProblemException) return null;
      throw error;
    });
    if (!admin || !current?.canWrite) return 'not-possible';
    const { firstName, lastName, email } = current.proposal;
    let created: CreatedIdpUser;
    try {
      created = await admin.createUser(accessToken, { username, firstName, lastName, email }, invite);
    } catch (error) {
      this.logger.warn(`Account at the identity server not created: ${describeError(error)}`);
      return error instanceof IdpRequestError && error.status < 500 ? 'rejected' : 'unavailable';
    }
    const entry = { kind: 'change', userId: user.id, userName: user.name, memberId, block: ACCOUNT_AUDIT_BLOCK, field: 'account.pending', oldValue: null, newValue: username } as const;
    try {
      await this.repo.markPending(memberId, { subject: created.subject, username }, [entry]);
    } catch (error) {
      this.logger.error(`Account ${created.subject} exists at the identity server but was not saved: ${describeError(error)}`);
      return 'not-saved';
    }
    const linkKept = !created.inviteLink || (await this.keepInvite(user.id, memberId, created.inviteLink));
    return created.inviteSent && linkKept ? 'created' : 'invite-failed';
  }

  private async keepInvite(userId: string, memberId: string, inviteLink: string): Promise<boolean> {
    try {
      await this.cache.set(inviteKey(userId, memberId), inviteLink, INVITE_LINK_TTL_SECONDS);
      return true;
    } catch (error) {
      this.logger.error(`Invite link not stored: ${describeError(error)}`);
      return false;
    }
  }

  private async assertCreatable(access: AccessContext, memberId: string, { invite }: Pick<CreateIdpAccountBody, 'invite'>): Promise<MemberAccountResponse> {
    const current = await this.account(access, memberId);
    if (!current.permission.granted) throw ProblemException.conflict('account-permission-missing', 'Permission "account-access" missing');
    if (current.state === 'active' || current.state === 'blocked') throw ProblemException.conflict('already-linked');
    if (invite === 'email' && !current.proposal.email) throw ProblemException.validation([{ path: '/body/invite', code: 'invalid_value' }], 'No e-mail address for the invitation');
    return current;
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
    if (before?.userId) this.audit.change({ field: 'account.user', oldValue: before.userId, newValue: null });
    if (before?.ibanRemoved) this.audit.change({ field: 'iban', oldValue: null, newValue: null });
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
