import { Inject, Injectable } from '@nestjs/common';
import { EXITED_STATUS_KEY, type JoinSettings, type JoinSettingsResponse } from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AppConfig } from '../config/app-config.service';
import { MailService } from '../mail/mail.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentRepository } from '../members-core/consents/consent.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { JoinSettingsRepository } from './join-settings.repository';
import { StatuteService } from './statute.service';

export const JOIN_SETTINGS_AUDIT_BLOCK = 'join-settings';

@Injectable()
export class JoinSettingsService {
  constructor(
    @Inject(JoinSettingsRepository) private readonly repo: JoinSettingsRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AppConfig) private readonly config: AppConfig,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  get(): Promise<JoinSettings> {
    return this.repo.get();
  }

  async enabled(): Promise<JoinSettings | null> {
    const settings = await this.repo.get();
    return settings.enabled && this.mail.configured() ? settings : null;
  }

  publicUrl(): string {
    return `${this.config.get('PUBLIC_BASE_URL').replace(/\/+$/, '')}/aufnahme`;
  }

  async view(): Promise<JoinSettingsResponse> {
    const content = await this.statute.at(this.clock.today());
    const types = (await this.consents.types()).filter((t) => t.archivedAt === null);
    return {
      settings: await this.repo.get(),
      mailConfigured: this.mail.configured(),
      publicUrl: this.publicUrl(),
      models: content.models.map((m) => ({ key: m.key, name: m.name, annualFeeCents: m.annualFeeCents, feeIsMinimum: m.feeIsMinimum })),
      consentTypes: types.map((t) => ({ id: t.id, name: t.name })),
      statuses: content.statuses.filter((s) => s.key !== EXITED_STATUS_KEY).map((s) => ({ key: s.key, name: s.name })),
    };
  }

  async save(settings: JoinSettings): Promise<JoinSettingsResponse> {
    if (settings.enabled && !this.mail.configured()) throw ProblemException.conflict('mail-not-configured', 'SMTP is not configured');
    const view = await this.view();
    const errors = [
      ...settings.modelKeys.flatMap((key, i) => (view.models.some((m) => m.key === key) ? [] : [{ path: `/body/modelKeys/${i}`, code: 'invalid_value' }])),
      ...settings.consentTypeIds.flatMap((id, i) => (view.consentTypes.some((t) => t.id === id) ? [] : [{ path: `/body/consentTypeIds/${i}`, code: 'invalid_value' }])),
      ...(settings.startStatusKey && !view.statuses.some((s) => s.key === settings.startStatusKey) ? [{ path: '/body/startStatusKey', code: 'invalid_value' }] : []),
    ];
    if (errors.length) throw ProblemException.validation(errors);
    const normalized = { ...settings, modelKeys: [...new Set(settings.modelKeys)], consentTypeIds: [...new Set(settings.consentTypeIds)] };
    const before = await this.repo.save(normalized);
    this.audit.diff(before as unknown as Record<string, unknown>, normalized as unknown as Record<string, unknown>);
    return { ...view, settings: normalized };
  }
}
