import { Inject, Injectable } from '@nestjs/common';
import {
  ageOn,
  CONSENT_SELF_AGE,
  FORM_CODE_LIMITS,
  type ConsentCodeResponse,
  type SubmitConsentCodeBody,
  type VerifyConsentCodeResponse,
} from '@vm-web/shared';
import type { RequestAuth } from '../access/decorators';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { AuditRepository } from '../members-core/audit/audit.repository';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MemberConsentsService } from '../privacy/member-consents.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { hashSecret, newToken } from './form-codes';
import { FORM_TEXTS } from './form-texts';
import { FormsRepository } from './forms.repository';
import { formState, FormsService } from './forms.service';

const TOKEN_MINUTES = 30;
export const CODE_MISS_LIMIT = { misses: 20, windowSeconds: 3600 };
export const CONSENT_CODE_AUDIT_BLOCK = 'consents';

type FormRow = NonNullable<Awaited<ReturnType<FormsRepository['byCodeHash']>>>;

@Injectable()
export class ConsentCodeService {
  constructor(
    @Inject(FormsRepository) private readonly repo: FormsRepository,
    @Inject(FormsService) private readonly forms: FormsService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(MemberConsentsService) private readonly memberConsents: MemberConsentsService,
    @Inject(AuditRepository) private readonly audit: AuditRepository,
    @Inject(ClubSettingsRepository) private readonly club: ClubSettingsRepository,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(CACHE_SERVICE) private readonly cache: ICacheService,
  ) {}

  async resolve(code: string, auth: RequestAuth | undefined, ip: string): Promise<ConsentCodeResponse> {
    const row = await this.find(code, ip);
    if (!row) return { state: 'invalid' };
    const today = this.scope.today();
    if (auth && (await this.canWrite(auth, row.member.id))) return { state: 'quick-entry', code };
    const state = formState(row.form, today);
    if (state === 'used' || state === 'expired' || state === 'locked') return { state };
    if (state === 'invalidated') return { state: 'invalid' };
    const clubName = (await this.club.get()).clubName;
    const types = await this.printedTypes(row);
    if (auth) {
      if (row.member.accountUserId !== auth.user.id) return { state: 'foreign' };
      const current = await this.memberConsents.items(row.member.id);
      return {
        state: 'self',
        code,
        clubName,
        name: `${row.member.firstName} ${row.member.lastName}`,
        validUntil: row.form.validUntil,
        needsGuardian: this.underAge(row, today),
        types: types.map((t) => ({ ...t, current: current.find((c) => c.type.id === t.id)?.state ?? 'open' })),
      };
    }
    return { state: 'anonymous', code, clubName, initials: `${row.member.firstName.charAt(0)}. ${row.member.lastName.charAt(0)}.`, validUntil: row.form.validUntil, types };
  }

  async verify(code: string, birthDate: string, ip: string): Promise<VerifyConsentCodeResponse> {
    const row = await this.usableForm(code, ip);
    const failures = await this.repo.reserveAttempt(row.form.id, FORM_CODE_LIMITS.maxAttempts);
    if (failures === null) throw new ProblemException(423, 'form-code-locked', 'Too many failed attempts');
    if (!row.member.birthDate || row.member.birthDate !== birthDate) {
      if (failures >= FORM_CODE_LIMITS.maxAttempts) throw new ProblemException(423, 'form-code-locked', 'Too many failed attempts');
      throw new ProblemException(400, 'form-code-mismatch', `Birth date does not match (${FORM_CODE_LIMITS.maxAttempts - failures} attempts left)`);
    }
    await this.repo.releaseAttempt(row.form.id);
    const token = newToken();
    await this.repo.setToken(row.form.id, hashSecret(token), new Date(Date.now() + TOKEN_MINUTES * 60_000));
    const current = await this.memberConsents.items(row.member.id);
    return {
      token,
      name: `${row.member.firstName} ${row.member.lastName}`,
      needsGuardian: this.underAge(row, this.scope.today()),
      types: current.map((c) => ({ id: c.type.id, current: c.state })),
    };
  }

  async submit(code: string, body: SubmitConsentCodeBody, auth: RequestAuth | undefined, csrfValid: boolean, ip: string): Promise<void> {
    const row = await this.usableForm(code, ip);
    const today = this.scope.today();
    let recordedBy: string | null = null;
    if (body.token) {
      const valid = row.form.tokenHash === hashSecret(body.token) && !!row.form.tokenUntil && row.form.tokenUntil.getTime() > Date.now();
      if (!valid) throw ProblemException.unauthenticated('Verification expired');
    } else {
      if (!auth || row.member.accountUserId !== auth.user.id) throw ProblemException.unauthenticated('Verification required');
      if (!csrfValid) throw new ProblemException(403, 'csrf-invalid');
      recordedBy = auth.user.id;
    }
    if (this.underAge(row, today) && !body.grantedBy) throw ProblemException.validation([{ path: '/body/grantedBy', code: 'too_small' }], 'Guardian required below 16');
    const before = await this.memberConsents.items(row.member.id);
    const allowed = new Set((await this.printedTypes(row)).map((t) => t.id));
    if (body.decisions.some((d) => !allowed.has(d.consentTypeId))) throw ProblemException.validation([{ path: '/body/decisions', code: 'invalid_value' }]);
    const result = await this.repo.consume(row.form.id, {
      decisions: body.decisions,
      decidedOn: today,
      form: 'form-code',
      via: 'online',
      grantedByName: body.grantedBy,
      recordedBy,
      today,
    });
    if (result === 'not-usable') throw ProblemException.conflict('form-code-invalid', 'Form already used, invalidated or expired');
    const userName = recordedBy && auth ? auth.user.name : FORM_TEXTS.onlineActor;
    const entries: Parameters<AuditRepository['insert']>[0][number][] = [];
    await this.forms.afterDecisions(row.member.id, before, body.decisions, (change) =>
      entries.push({ kind: 'change', userId: recordedBy, userName, memberId: change.memberId, block: CONSENT_CODE_AUDIT_BLOCK, field: change.field, oldValue: change.oldValue, newValue: change.newValue }),
    );
    await this.audit.insert(entries);
  }

  private async find(code: string, ip: string): Promise<FormRow | null> {
    const key = `consent-code:miss:${ip}`;
    const misses = (await this.cache.get<number>(key)) ?? 0;
    if (misses >= CODE_MISS_LIMIT.misses) throw new ProblemException(429, 'rate-limited', 'Too many unknown form codes from this address');
    const row = await this.repo.byCodeHash(hashSecret(code));
    if (!row) await this.cache.set(key, misses + 1, CODE_MISS_LIMIT.windowSeconds);
    return row ?? null;
  }

  private async usableForm(code: string, ip: string): Promise<FormRow> {
    const row = await this.find(code, ip);
    if (!row) throw ProblemException.notFound();
    const state = formState(row.form, this.scope.today());
    if (state === 'locked') throw new ProblemException(423, 'form-code-locked', 'Too many failed attempts');
    if (state !== 'open') throw ProblemException.conflict('form-code-invalid', `Form is ${state}`);
    return row;
  }

  private async printedTypes(row: FormRow) {
    const today = this.scope.today();
    const [types, versions] = await Promise.all([this.forms.currentTypes(today), this.consents.textVersions()]);
    return types.filter((t) => t.id in row.form.textVersions).map((t) => ({ id: t.id, name: t.name, text: versions.find((v) => v.id === row.form.textVersions[t.id])?.text ?? t.text }));
  }

  private underAge(row: FormRow, today: string): boolean {
    return !!row.member.birthDate && ageOn(row.member.birthDate, today) < CONSENT_SELF_AGE;
  }

  private async canWrite(auth: RequestAuth, memberId: string): Promise<boolean> {
    if (!auth.access.anyEnsemble.has('member.write')) return false;
    const rows = await this.repo.candidates(this.scope.condition(auth.access, 'member.write', members.id), this.scope.today(), { memberIds: [memberId] });
    return rows.length > 0;
  }
}
