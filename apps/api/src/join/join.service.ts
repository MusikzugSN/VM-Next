import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { addDays, ageOn, JOIN_FIELDS, JOIN_GUARDIAN_AGE, type JoinConfirmResponse, type JoinFormResponse, type JoinSettings, type JoinSubmitBody, type ValidationError } from '@vm-web/shared';
import { CACHE_SERVICE, type ICacheService } from '../cache/cache.service';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { startOfDayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { hashSecret, newToken } from '../forms/form-codes';
import { MailService } from '../mail/mail.service';
import { JoinSettingsService } from '../member-settings/join-settings.service';
import { StatuteService } from '../member-settings/statute.service';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { MaintenanceService } from '../privacy/maintenance.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { ApplicationsRepository, type ApplicationRow } from './applications.repository';
import { JOIN_TEXTS } from './join-texts';

const RATE_LIMIT = { submissions: 5, windowSeconds: 3600 };
const MAX_AGE = 120;

@Injectable()
export class JoinService implements OnModuleInit {
  constructor(
    @Inject(ApplicationsRepository) private readonly repo: ApplicationsRepository,
    @Inject(JoinSettingsService) private readonly settings: JoinSettingsService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(ClubSettingsRepository) private readonly club: ClubSettingsRepository,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(MaintenanceService) private readonly maintenance: MaintenanceService,
    @Inject(CACHE_SERVICE) private readonly cache: ICacheService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    this.maintenance.register('unconfirmedApplicationsRemoved', async (today) => {
      const { confirmDays } = await this.settings.get();
      return this.repo.deleteUnconfirmed(startOfDayIn(addDays(today, -confirmDays), this.config.get('APP_TIMEZONE')));
    });
  }

  async form(): Promise<JoinFormResponse> {
    const settings = await this.requireEnabled();
    const today = this.clock.today();
    const content = await this.statute.at(today);
    const consents = await this.offeredConsents(settings, today);
    return {
      clubName: (await this.club.get()).clubName,
      fields: settings.fields,
      models: content.models.filter((m) => settings.modelKeys.includes(m.key)).map((m) => ({ key: m.key, name: m.name, annualFeeCents: m.annualFeeCents, feeIsMinimum: m.feeIsMinimum })),
      consents: consents.map((c) => ({ id: c.id, name: c.name, text: c.text })),
      links: { statuteUrl: content.links.statuteUrl, feeRulesUrl: content.links.feeRulesUrl },
      guardianAge: JOIN_GUARDIAN_AGE,
      today,
    };
  }

  async submit(body: JoinSubmitBody, ip: string): Promise<void> {
    const settings = await this.requireEnabled();
    const key = `join:submit:${ip}`;
    const now = Date.now();
    const current = (await this.cache.get<{ count: number; resetAt: number }>(key)) ?? { count: 0, resetAt: now + RATE_LIMIT.windowSeconds * 1000 };
    if (current.count >= RATE_LIMIT.submissions) throw new ProblemException(429, 'rate-limited', 'Too many applications from this address');
    await this.cache.set(key, { count: current.count + 1, resetAt: current.resetAt }, Math.max(1, Math.ceil((current.resetAt - now) / 1000)));
    if (body.website) return;

    const today = this.clock.today();
    const form = await this.form();
    const errors: ValidationError[] = [];
    const age = ageOn(body.birthDate, today);
    if (body.birthDate > today || age > MAX_AGE) errors.push({ path: '/body/birthDate', code: 'invalid_value' });
    const values: Record<string, unknown> = { ...body };
    const parts: Record<(typeof JOIN_FIELDS)[number], string[]> = { address: ['street', 'postalCode', 'city'], phone: ['phone'], gender: ['gender'], instrument: ['instrument'] };
    for (const field of JOIN_FIELDS) {
      const mode = settings.fields[field];
      for (const part of parts[field]) {
        if (mode === 'hidden') values[part] = null;
        else if (mode === 'required' && !values[part]) errors.push({ path: `/body/${part}`, code: 'too_small' });
      }
    }
    if (form.models.length && !form.models.some((m) => m.key === body.modelKey)) errors.push({ path: '/body/modelKey', code: 'invalid_value' });
    if (!form.models.length) values['modelKey'] = null;
    const offered = new Set(form.consents.map((c) => c.id));
    body.consents.forEach((c, i) => {
      if (!offered.has(c.consentTypeId)) errors.push({ path: `/body/consents/${i}/consentTypeId`, code: 'invalid_value' });
    });
    if (age < JOIN_GUARDIAN_AGE && !body.guardian) errors.push({ path: '/body/guardian', code: 'too_small' });
    if (age >= JOIN_GUARDIAN_AGE) values['guardian'] = null;
    if (errors.length) throw ProblemException.validation(errors);

    const consents = await this.offeredConsents(settings, today);
    const versions = await this.statute.versions();
    const statuteFrom = versions.items.filter((v) => v.validFrom <= today).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0]?.validFrom ?? null;
    const token = newToken();
    const submitted = values as JoinSubmitBody;
    const data = {
      firstName: submitted.firstName,
      lastName: submitted.lastName,
      birthDate: submitted.birthDate,
      email: submitted.email,
      gender: submitted.gender,
      phone: submitted.phone,
      street: submitted.street,
      postalCode: submitted.postalCode,
      city: submitted.city,
      instrument: submitted.instrument,
      modelKey: submitted.modelKey,
      consents: submitted.consents,
      guardian: submitted.guardian,
    };
    const id = uuidv7();
    await this.repo.create({
      id,
      firstName: body.firstName,
      lastName: body.lastName,
      email: body.email,
      data,
      consentVersions: Object.fromEntries(consents.filter((c) => body.consents.some((b) => b.consentTypeId === c.id)).map((c) => [c.id, c.versionId])),
      statuteValidFrom: statuteFrom,
      tokenHash: hashSecret(token),
    });
    await this.sendConfirmation({ firstName: body.firstName, email: body.email }, token, settings);
  }

  async confirm(token: string): Promise<JoinConfirmResponse> {
    const result = await this.repo.confirm(hashSecret(token));
    if (result === 'not-found') throw ProblemException.notFound();
    return { state: result };
  }

  async resendConfirmation(row: ApplicationRow): Promise<boolean> {
    if (row.state !== 'unconfirmed') throw ProblemException.conflict('conflict', 'Application is not waiting for confirmation');
    const token = newToken();
    if (!(await this.sendConfirmation(row, token, await this.settings.get()))) return false;
    if (!(await this.repo.setToken(row.id, hashSecret(token)))) throw ProblemException.conflict('conflict', 'Application is not waiting for confirmation');
    return true;
  }

  async sendRejection(row: ApplicationRow, reason: string): Promise<boolean> {
    if (!row.confirmedAt) return false;
    const clubName = (await this.club.get()).clubName;
    return this.mail.send({ to: row.email, subject: JOIN_TEXTS.rejected.subject(clubName), text: JOIN_TEXTS.rejected.text(row.firstName, clubName, reason) });
  }

  private async sendConfirmation(person: { firstName: string; email: string }, token: string, settings: JoinSettings): Promise<boolean> {
    const clubName = (await this.club.get()).clubName;
    const link = `${this.config.get('PUBLIC_BASE_URL').replace(/\/+$/, '')}/aufnahme/bestaetigen/${token}`;
    return this.mail.send({ to: person.email, subject: JOIN_TEXTS.confirm.subject(clubName), text: JOIN_TEXTS.confirm.text(person.firstName, clubName, link, settings.confirmDays) });
  }

  private async requireEnabled(): Promise<JoinSettings> {
    const settings = await this.settings.enabled();
    if (!settings) throw ProblemException.notFound('Online application is switched off');
    return settings;
  }

  private async offeredConsents(settings: JoinSettings, today: string) {
    const [types, versions] = await Promise.all([this.consents.types(), this.consents.textVersions()]);
    return types
      .filter((t) => t.archivedAt === null && settings.consentTypeIds.includes(t.id))
      .flatMap((t) => {
        const own = versions.filter((v) => v.consentTypeId === t.id);
        const current = [...own].reverse().find((v) => v.validFrom <= today) ?? own[0];
        return current ? [{ id: t.id, name: t.name, effects: t.effects, text: current.text, versionId: current.id }] : [];
      });
  }
}
