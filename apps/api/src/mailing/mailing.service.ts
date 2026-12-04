import { Inject, Injectable, Logger, Optional, StreamableFile, type OnApplicationBootstrap, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  addDays,
  ageOn,
  EXITED_STATUS_KEY,
  memberMasterFieldsSchema,
  latestPerType,
  qualificationStateOn,
  renderMailText,
  unknownPlaceholders,
  type MailHistoryResponse,
  type MailingFilterOptionsResponse,
  type MailTemplatesResponse,
  type MailValues,
  type RecipientFilter,
  type RecipientListsResponse,
  type ResolvedRecipientsResponse,
  type SaveMailTemplateBody,
  type SendMailBody,
  type SendMailResponse,
  type TestMailBody,
  type TestMailResponse,
  type UnsubscribeResponse,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import type { AccessUser } from '../access/access.repository';
import { ProblemException } from '../common/problem-details/problem.exception';
import { startOfDayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { members } from '../db/schema';
import { hashSecret, newToken } from '../forms/form-codes';
import { MailService } from '../mail/mail.service';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { AuditRepository } from '../members-core/audit/audit.repository';
import { ConsentGate } from '../members-core/consents/consent-gate.service';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { DocumentService } from '../members-core/documents/document.service';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MaintenanceService } from '../privacy/maintenance.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { MAILING_TEXTS as T } from './mailing-texts';
import { MailingRepository, type NewRecipient } from './mailing.repository';

export const MAILING_AUDIT_BLOCK = 'mailing';
export const RECIPIENT_RETENTION_DAYS = 180;
const mailAddress = memberMasterFieldsSchema.shape.email.unwrap();
const isMailAddress = (value: string) => !/[\r\n<>]/.test(value) && mailAddress.safeParse(value.trim()).success;
export const MAIL_QUEUE = { batch: 20, intervalMs: 30_000, staleMinutes: 10, maxAttempts: 3 } as const;

interface Recipient {
  email: string;
  name: string;
  via: 'member' | 'guardian';
  memberIds: string[];
  forNames: string[];
  gender: string | null;
  firstName: string;
  lastName: string;
}

interface Resolved {
  complete: boolean;
  recipients: Recipient[];
  excluded: ResolvedRecipientsResponse['excluded'];
}

type Purpose = 'reports' | 'mail';

@Injectable()
export class MailingService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MailingService.name);
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<number> | null = null;

  constructor(
    @Inject(MailingRepository) private readonly repo: MailingRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(ConsentGate) private readonly consents: ConsentGate,
    @Inject(ConsentRepository) private readonly consentRepo: ConsentRepository,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ClubSettingsRepository) private readonly club: ClubSettingsRepository,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
    @Inject(AuditRepository) private readonly auditRepo: AuditRepository,
    @Inject(AppConfig) private readonly config: AppConfig,
    @Optional() @Inject(MaintenanceService) private readonly maintenance: MaintenanceService | null,
  ) {}

  onModuleInit(): void {
    this.maintenance?.register('mailRecipientsAnonymized', (today) => this.repo.anonymizeBefore(startOfDayIn(addDays(today, -RECIPIENT_RETENTION_DAYS), this.config.get('APP_TIMEZONE'))));
  }

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.processQueue(), MAIL_QUEUE.intervalMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async filterOptions(access: AccessContext): Promise<MailingFilterOptionsResponse> {
    this.assert(access, 'reports');
    const content = await this.statute.at(this.scope.today());
    const ensembleIds = access.isAdmin ? 'all' : access.ensemblesWith('member.reports');
    return {
      ensembles: await this.repo.ensembleOptions(ensembleIds),
      statuses: content.statuses.filter((s) => s.key !== EXITED_STATUS_KEY).map((s) => ({ key: s.key, name: s.name })),
      models: content.models.map((m) => ({ key: m.key, name: m.name })),
      qualificationTypes: await this.repo.qualificationTypeOptions(),
      mailConfigured: this.mail.configured(),
      canSend: access.anyEnsemble.has('member.mail'),
    };
  }

  async resolve(access: AccessContext, filter: RecipientFilter, necessary: boolean): Promise<ResolvedRecipientsResponse> {
    this.assert(access, 'reports');
    const resolved = await this.resolveFor(access, 'reports', filter, necessary);
    this.audit.subjects(resolved.recipients.flatMap((r) => r.memberIds));
    return { complete: resolved.complete, recipients: resolved.recipients.map((r) => ({ email: r.email, name: r.name, via: r.via, forNames: r.forNames })), excluded: resolved.excluded };
  }

  async exportRecipients(access: AccessContext, filter: RecipientFilter, necessary: boolean): Promise<StreamableFile> {
    this.assert(access, 'reports');
    const resolved = await this.resolveFor(access, 'reports', filter, necessary);
    this.audit.subjects(resolved.recipients.flatMap((r) => r.memberIds));
    const x = T.export;
    const buffer = await this.documents.xlsx([
      { name: x.sheet, columns: x.columns.map((header) => ({ header, width: 28 })), rows: resolved.recipients.map((r) => [r.name, r.email, x.via[r.via], r.forNames.join(', ')]) },
      { name: x.excludedSheet, columns: x.excludedColumns.map((header) => ({ header, width: 32 })), rows: resolved.excluded.map((e) => [e.member.name, x.reasons[e.reason]]) },
    ]);
    return new StreamableFile(buffer, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${x.file}"` });
  }

  async lists(access: AccessContext): Promise<RecipientListsResponse> {
    this.assert(access, 'reports');
    return { items: (await this.repo.lists()).map((l) => ({ id: l.id, name: l.name, filter: l.filter, updatedAt: l.updatedAt.toISOString(), updatedBy: l.updatedByName })) };
  }

  async saveList(access: AccessContext, user: AccessUser, name: string, filter: RecipientFilter): Promise<RecipientListsResponse> {
    this.assert(access, 'reports');
    await this.repo.saveList(name, filter, user);
    return this.lists(access);
  }

  async deleteList(access: AccessContext, id: string): Promise<RecipientListsResponse> {
    this.assert(access, 'reports');
    if (!(await this.repo.deleteList(id))) throw ProblemException.notFound();
    return this.lists(access);
  }

  async templates(access: AccessContext): Promise<MailTemplatesResponse> {
    this.assert(access, 'mail');
    return { items: (await this.repo.templates()).map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body, necessary: t.necessary, updatedAt: t.updatedAt.toISOString() })) };
  }

  async saveTemplate(access: AccessContext, user: AccessUser, body: SaveMailTemplateBody): Promise<MailTemplatesResponse> {
    this.assert(access, 'mail');
    this.assertPlaceholders(body.subject, body.body);
    if (!(await this.repo.saveTemplate(body, user.id))) throw ProblemException.notFound();
    return this.templates(access);
  }

  async deleteTemplate(access: AccessContext, id: string): Promise<MailTemplatesResponse> {
    this.assert(access, 'mail');
    if (!(await this.repo.deleteTemplate(id))) throw ProblemException.notFound();
    return this.templates(access);
  }

  async send(access: AccessContext, user: AccessUser, body: SendMailBody): Promise<SendMailResponse> {
    this.assert(access, 'mail');
    this.assertPlaceholders(body.subject, body.body);
    if (!this.mail.configured()) throw ProblemException.conflict('mail-not-configured');
    const list = body.listId ? await this.repo.list(body.listId) : null;
    if (body.listId && !list) throw ProblemException.validation([{ path: '/body/listId', code: 'invalid_value' }]);
    const resolved = await this.resolveFor(access, 'mail', body.filter, body.necessary);
    if (!resolved.recipients.length) throw ProblemException.validation([{ path: '/body/filter', code: 'too_small' }]);
    const rows: NewRecipient[] = resolved.recipients.map((r) => {
      const token = body.necessary ? null : newToken();
      return { email: r.email, memberIds: r.memberIds, vars: this.values(r), tokenHash: token && hashSecret(token), pendingToken: token };
    });
    const sendId = await this.repo.createSend({ userId: user.id, userName: user.name, listName: list?.name ?? null, subject: body.subject, body: body.body, necessary: body.necessary }, rows);
    for (const r of resolved.recipients) for (const memberId of r.memberIds) this.audit.change({ field: 'mail', oldValue: list?.name ?? null, newValue: body.subject, memberId });
    void this.processQueue();
    return { sendId, recipients: rows.length };
  }

  async test(user: AccessUser, access: AccessContext, body: TestMailBody): Promise<TestMailResponse> {
    this.assert(access, 'mail');
    this.assertPlaceholders(body.subject, body.body);
    if (!this.mail.configured()) throw ProblemException.conflict('mail-not-configured');
    if (!user.email) throw ProblemException.conflict('mail-no-address');
    const [firstName = user.name, ...rest] = user.name.split(' ');
    const values: MailValues = { anrede: T.salutation(null, firstName), vorname: firstName, nachname: rest.join(' '), kind_vorname: firstName };
    const footer = body.necessary ? '' : T.unsubscribe((await this.club.get()).clubName, `${this.baseUrl()}/abbestellen/test`);
    const ok = await this.mail.send({ to: user.email, subject: T.testPrefix + renderMailText(body.subject, values), text: renderMailText(body.body, values) + footer });
    if (!ok) throw new ProblemException(502, 'mail-not-configured', 'The mail server did not accept the test mail');
    return { sentTo: user.email };
  }

  async history(access: AccessContext): Promise<MailHistoryResponse> {
    this.assert(access, 'mail');
    return {
      items: (await this.repo.history(100)).map((h) => ({
        id: h.id,
        createdAt: h.createdAt.toISOString(),
        by: h.by,
        listName: h.listName,
        subject: h.subject,
        necessary: h.necessary,
        recipients: h.recipients,
        sent: Number(h.sent),
        failed: Number(h.failed),
        state: Number(h.open) === 0 ? 'done' : Number(h.sent) + Number(h.failed) > 0 ? 'sending' : 'queued',
      })),
    };
  }

  async unsubscribe(token: string): Promise<UnsubscribeResponse> {
    const today = this.scope.today();
    const result = await this.repo.recipientByToken(hashSecret(token));
    if (!result) throw ProblemException.notFound();
    const typeIds = await this.consentRepo.typeIdsWithEffect('email');
    const revoked = new Set((await this.consentRepo.latestDecisions(result.memberIds, typeIds)).filter((d) => d.decision === 'revoked').map((d) => `${d.memberId}/${d.consentTypeId}`));
    const entries: Parameters<AuditRepository['insert']>[0][number][] = [];
    for (const memberId of result.memberIds) {
      for (const consentTypeId of typeIds) {
        if (revoked.has(`${memberId}/${consentTypeId}`)) continue;
        const recorded = await this.consentRepo.record({ memberId, consentTypeId, decision: 'revoked', form: 'online', decidedOn: today, grantedByName: null, recordedBy: null });
        if (recorded === 'recorded') entries.push({ kind: 'change', userId: null, userName: T.unsubscribedBy, memberId, block: MAILING_AUDIT_BLOCK, field: `consent.${consentTypeId}`, oldValue: null, newValue: 'revoked' });
      }
    }
    await this.auditRepo.insert(entries);
    await this.repo.markUnsubscribed(result.id);
    return { unsubscribedOn: today };
  }

  processQueue(): Promise<number> {
    if (this.running) return this.running;
    this.running = this.drain().finally(() => (this.running = null));
    return this.running;
  }

  private async drain(): Promise<number> {
    let sent = 0;
    const clubName = (await this.club.get()).clubName;
    for (;;) {
      const batch = await this.repo.claim(MAIL_QUEUE.batch, new Date(Date.now() - MAIL_QUEUE.staleMinutes * 60_000));
      if (!batch.length) return sent;
      const allowed = await this.consents.allowed([...new Set(batch.filter((r) => !r.necessary).flatMap((r) => r.memberIds))], 'email');
      for (const [index, row] of batch.entries()) {
        if (!row.necessary && (!row.pendingToken || !row.memberIds.some((id) => allowed.has(id)))) {
          await this.repo.finish(row.id, 'failed');
          continue;
        }
        const footer = row.pendingToken ? T.unsubscribe(clubName, `${this.baseUrl()}/abbestellen/${row.pendingToken}`) : '';
        const ok = await this.mail.send({ to: row.email, subject: renderMailText(row.subject, row.vars), text: renderMailText(row.body, row.vars) + footer });
        if (ok) sent++;
        await this.repo.finish(row.id, ok ? 'sent' : row.attempts >= MAIL_QUEUE.maxAttempts ? 'failed' : 'pending');
        if (!ok && row.attempts < MAIL_QUEUE.maxAttempts) {
          await this.repo.unclaim(batch.slice(index + 1).map((r) => r.id));
          return sent;
        }
      }
    }
  }

  private async resolveFor(access: AccessContext, purpose: Purpose, filter: RecipientFilter, necessary: boolean): Promise<Resolved> {
    const permission = purpose === 'reports' ? 'member.reports' : 'member.mail';
    const visible = this.scope.condition(access, permission, members.id, 'member.read');
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const candidates = (await this.repo.candidates(visible, today)).filter((m) => m.statusKey !== null && m.statusKey !== EXITED_STATUS_KEY);
    const ensembleSets = filter.ensembleIds.length ? this.group((await this.repo.ensembleAssignments(visible, today)).map((r) => [r.memberId, r.ensembleId])) : null;
    const modelSets = filter.modelKeys.length ? this.group((await this.repo.models(visible, today)).map((r) => [r.memberId, r.modelKey])) : null;
    const due = filter.qualificationTypeId
      ? new Set(latestPerType(await this.repo.qualifications(visible, filter.qualificationTypeId), (r) => r.memberId).filter((r) => qualificationStateOn(r.validUntil, r.reminderMonths, today) !== 'valid').map((r) => r.memberId))
      : null;
    const matches = candidates.filter((m) => {
      const age = m.birthDate ? ageOn(m.birthDate, today) : null;
      if (ensembleSets && !filter.ensembleIds.some((id) => ensembleSets.get(m.id)?.has(id))) return false;
      if (filter.statusKeys.length && !filter.statusKeys.includes(m.statusKey as string)) return false;
      if (modelSets && !filter.modelKeys.some((key) => modelSets.get(m.id)?.has(key))) return false;
      if (filter.minAge !== null && (age === null || age < filter.minAge)) return false;
      if (filter.maxAge !== null && (age === null || age > filter.maxAge)) return false;
      if (filter.votingOnly) {
        const canVote = content.statuses.find((s) => s.key === m.statusKey)?.canVote ?? false;
        if (!canVote || (content.voting.minAge > 0 && (age === null || age < content.voting.minAge))) return false;
      }
      if (due && !due.has(m.id)) return false;
      return true;
    });
    const allowed = necessary ? new Set(matches.map((m) => m.id)) : await this.consents.allowed(matches.map((m) => m.id), 'email');
    const excluded: Resolved['excluded'] = [];
    const byEmail = new Map<string, Recipient>();
    const add = (email: string, person: { firstName: string; lastName: string; gender: string | null }, via: Recipient['via'], member: (typeof matches)[number]) => {
      const key = email.trim().toLowerCase();
      const existing = byEmail.get(key);
      if (existing) {
        if (!existing.memberIds.includes(member.id)) existing.memberIds.push(member.id);
        if (via === 'guardian' && !existing.forNames.includes(member.firstName)) existing.forNames.push(member.firstName);
        return;
      }
      byEmail.set(key, { email: email.trim(), name: `${person.firstName} ${person.lastName}`.trim(), via, memberIds: [member.id], forNames: via === 'guardian' ? [member.firstName] : [], gender: person.gender, firstName: person.firstName, lastName: person.lastName });
    };
    const guardians = filter.target === 'members' ? new Map<string, Awaited<ReturnType<MailingRepository['guardians']>>>() : this.groupRows(await this.repo.guardians(matches.map((m) => m.id)));
    for (const member of matches) {
      const ref = { id: member.id, name: `${member.firstName} ${member.lastName}` };
      if (!allowed.has(member.id)) {
        excluded.push({ member: ref, reason: 'no-consent' });
        continue;
      }
      let reached = false;
      let invalid = false;
      const consider = (email: string | null, person: { firstName: string; lastName: string; gender: string | null }, via: Recipient['via']) => {
        if (!email) return;
        if (!isMailAddress(email)) {
          invalid = true;
          return;
        }
        add(email, person, via, member);
        reached = true;
      };
      if (filter.target !== 'guardians') consider(member.email, member, 'member');
      if (filter.target !== 'members') {
        for (const g of guardians.get(member.id) ?? []) consider(g.email, { firstName: g.firstName ?? '', lastName: g.lastName ?? '', gender: g.gender }, 'guardian');
      }
      if (!reached) excluded.push({ member: ref, reason: invalid ? 'invalid-email' : 'no-email' });
    }
    return { complete: access.hasEverywhere(permission) && access.hasEverywhere('member.read'), recipients: [...byEmail.values()], excluded };
  }

  private values(r: Recipient): MailValues {
    const firstName = r.firstName || r.name;
    return { anrede: T.salutation(r.gender, firstName), vorname: firstName, nachname: r.lastName, kind_vorname: r.forNames.length ? T.childNames(r.forNames) : firstName };
  }

  private group(pairs: readonly (readonly [string, string])[]): Map<string, Set<string>> {
    const map = new Map<string, Set<string>>();
    for (const [key, value] of pairs) map.set(key, (map.get(key) ?? new Set()).add(value));
    return map;
  }

  private groupRows<R extends { memberId: string }>(rows: readonly R[]): Map<string, R[]> {
    const map = new Map<string, R[]>();
    for (const row of rows) map.set(row.memberId, [...(map.get(row.memberId) ?? []), row]);
    return map;
  }

  private assertPlaceholders(subject: string, body: string): void {
    const errors = [
      ...(unknownPlaceholders(subject).length ? [{ path: '/body/subject', code: 'unknown_placeholder' }] : []),
      ...(unknownPlaceholders(body).length ? [{ path: '/body/body', code: 'unknown_placeholder' }] : []),
    ];
    if (errors.length) throw ProblemException.validation(errors);
  }

  private baseUrl(): string {
    return this.config.get('PUBLIC_BASE_URL').replace(/\/+$/, '');
  }

  private assert(access: AccessContext, purpose: Purpose): void {
    if (!access.anyEnsemble.has(purpose === 'reports' ? 'member.reports' : 'member.mail')) throw ProblemException.forbidden();
  }
}
