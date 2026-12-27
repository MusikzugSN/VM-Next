import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  APP_ROUTES,
  type AcceptLegalTemplateBody,
  type ImprintData,
  type LegalDocument,
  type LegalDocumentStatus,
  type LegalLink,
  type LegalMissingField,
  type LegalModuleKey,
  type LegalPreviewBody,
  type LegalPreviewResponse,
  type LegalSettingsResponse,
  type LegalStatusResponse,
  type LegalTemplateState,
  type PrivacyData,
  type PublicLegalDocumentResponse,
  type UpdateLegalSettingsBody,
} from '@vm-web/shared';
import { createHash } from 'node:crypto';
import { ProblemException } from '../common/problem-details/problem.exception';
import { todayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import type { AcceptedLegalTemplate } from '../db/schema';
import { mailConfigured } from '../mail/mail-configured';
import { documentMissing, imprintMissing, privacyMissing, privacyWarnings } from './legal-completeness';
import { buildLegalContext } from './legal-context';
import { markdownToHtml } from './legal-markdown';
import { activeModules, composePrivacyTemplate } from './legal-modules';
import { escapeMarkdownInline, parseTemplate, renderTemplate, TemplateError } from './legal-renderer';
import { LEGAL_TEMPLATES, type ILegalTemplateSource } from './legal-template-source';
import { LEGAL_DOCUMENTS, LEGAL_STORE, type ILegalStore, type LegalAccountingUse, type LegalMemberUse, type LegalState } from './legal.store';

interface RenderInput {
  document: LegalDocument;
  template: AcceptedLegalTemplate;
  imprint: ImprintData;
  privacy: PrivacyData;
  active: readonly LegalModuleKey[];
  members: LegalMemberUse;
  accounting: LegalAccountingUse | null;
  asOf: string;
  preview: boolean;
}

@Injectable()
export class LegalService {
  private readonly logger = new Logger('Legal');

  constructor(
    @Inject(LEGAL_STORE) private readonly store: ILegalStore,
    @Inject(LEGAL_TEMPLATES) private readonly templates: ILegalTemplateSource,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async publicDocument(document: LegalDocument): Promise<PublicLegalDocumentResponse> {
    const state = await this.store.get();
    const row = state.documents[document];
    if (row.mode === 'link') return row.url ? { mode: 'link', url: row.url } : { mode: 'unavailable' };
    if (row.mode !== 'generated' || !row.acceptedTemplate) return { mode: 'unavailable' };
    if (this.missing(document, state).length) return { mode: 'unavailable' };
    const { active, members, accounting } = await this.usage();
    const asOf = await this.ensureAsOf(document, state, active, members, accounting);
    let rendered: { html: string; missing: string[] };
    try {
      rendered = this.render({
        document,
        template: row.acceptedTemplate,
        imprint: state.imprintData,
        privacy: state.privacyData,
        active,
        members,
        accounting,
        asOf,
        preview: false,
      });
    } catch (error) {
      if (!(error instanceof TemplateError)) throw error;
      this.logger.error(`${document}: accepted template ${row.acceptedTemplate.version} cannot be rendered: ${error.message}`);
      return { mode: 'unavailable' };
    }
    const { html, missing } = rendered;
    if (missing.length) {
      this.logger.error(`${document}: placeholders without value: ${missing.join(', ')}`);
      return { mode: 'unavailable' };
    }
    return { mode: 'generated', html, asOf, templateVersion: row.acceptedTemplate.version };
  }

  async privacyMarkdown(): Promise<string | null> {
    const state = await this.store.get();
    const row = state.documents.privacy;
    if (row.mode !== 'generated' || !row.acceptedTemplate || this.missing('privacy', state).length) return null;
    const { active, members, accounting } = await this.usage();
    const asOf = await this.ensureAsOf('privacy', state, active, members, accounting);
    try {
      const { markdown, missing } = this.renderMarkdown({ document: 'privacy', template: row.acceptedTemplate, imprint: state.imprintData, privacy: state.privacyData, active, members, accounting, asOf, preview: false });
      return missing.length ? null : markdown;
    } catch (error) {
      if (error instanceof TemplateError) return null;
      throw error;
    }
  }

  async links(): Promise<Record<LegalDocument, LegalLink>> {
    const state = await this.store.get();
    const link = (document: LegalDocument, internal: string): LegalLink => {
      const row = state.documents[document];
      return row.mode === 'link' && row.url ? { kind: 'external', href: row.url } : { kind: 'internal', href: internal };
    };
    return { imprint: link('imprint', APP_ROUTES.imprint), privacy: link('privacy', APP_ROUTES.privacy) };
  }

  async settings(): Promise<LegalSettingsResponse> {
    const state = await this.store.get();
    const { active } = await this.usage();
    const doc = (document: LegalDocument) => {
      const row = state.documents[document];
      const missingFields = this.missing(document, state);
      return {
        mode: row.mode,
        url: row.url,
        status: this.statusOf(document, state, missingFields),
        missingFields,
        template: this.templateState(document, state),
      };
    };
    return {
      imprint: doc('imprint'),
      privacy: doc('privacy'),
      imprintData: state.imprintData,
      privacyData: state.privacyData,
      activeModules: active,
      warnings: privacyWarnings(state.documents.privacy, state.privacyData),
      updatedAt: state.updatedAt?.toISOString() ?? null,
    };
  }

  async status(): Promise<LegalStatusResponse> {
    const state = await this.store.get();
    return {
      imprint: this.statusOf('imprint', state, this.missing('imprint', state)),
      privacy: this.statusOf('privacy', state, this.missing('privacy', state)),
      templateUpdateAvailable: LEGAL_DOCUMENTS.some(
        (d) => state.documents[d].mode === 'generated' && this.templateState(d, state).updateAvailable,
      ),
    };
  }

  async update(body: UpdateLegalSettingsBody): Promise<void> {
    await this.store.saveSettings({
      documents: { imprint: body.imprint, privacy: body.privacy },
      imprintData: body.imprintData,
      privacyData: body.privacyData,
    });
    const state = await this.store.get();
    for (const document of LEGAL_DOCUMENTS) {
      if (state.documents[document].mode === 'generated' && !state.documents[document].acceptedTemplate) {
        await this.store.accept(document, this.templates.shipped(document), new Date());
      }
    }
    await this.refreshAsOf();
  }

  async preview(body: LegalPreviewBody): Promise<LegalPreviewResponse> {
    const state = await this.store.get();
    const accepted = state.documents[body.document].acceptedTemplate;
    const template = body.templateVersion === 'available' || !accepted ? this.templates.shipped(body.document) : accepted;
    const { active, members, accounting } = await this.usage();
    const { html } = this.render({
      document: body.document,
      template,
      imprint: body.imprintData,
      privacy: body.privacyData,
      active,
      members,
      accounting,
      asOf: this.today(),
      preview: true,
    });
    const missingFields = this.generatedMissing(body.document, body.imprintData, body.privacyData);
    return { html, templateVersion: template.version, templateDate: template.date, missingFields };
  }

  async acceptTemplate(body: AcceptLegalTemplateBody): Promise<void> {
    const shipped = this.templates.shipped(body.document);
    if (body.version !== shipped.version) throw ProblemException.conflict('conflict', `Available version is ${shipped.version}`);
    const state = await this.store.get();
    if (state.documents[body.document].acceptedTemplate?.version === shipped.version) {
      throw ProblemException.conflict('conflict', 'Version already accepted');
    }
    await this.store.accept(body.document, shipped, new Date());
    await this.refreshAsOf();
  }

  private async usage(): Promise<{ active: LegalModuleKey[]; members: LegalMemberUse; accounting: LegalAccountingUse | null }> {
    const mailing = mailConfigured(this.config);
    const [membersInUse, fields, confirmDays, accounting, claimMails] = await Promise.all([this.store.hasMembers(), this.store.memberFields(), this.store.applicationConfirmDays(), this.store.accountingUse(), this.store.claimMails()]);
    const applicationConfirmDays = mailing ? confirmDays : null;
    return {
      active: activeModules({ membersInUse, onlineApplication: applicationConfirmDays !== null, accountingInUse: accounting !== null, claimMails: mailing && claimMails }),
      members: { fields, applicationConfirmDays, mailing },
      accounting,
    };
  }

  private generatedMissing(document: LegalDocument, imprint: ImprintData, privacy: PrivacyData): LegalMissingField[] {
    return document === 'imprint' ? imprintMissing(imprint) : privacyMissing(imprint, privacy, this.templates.authorities());
  }

  private missing(document: LegalDocument, state: LegalState): LegalMissingField[] {
    return documentMissing(state.documents[document], () => this.generatedMissing(document, state.imprintData, state.privacyData));
  }

  private statusOf(document: LegalDocument, state: LegalState, missing: readonly LegalMissingField[]): LegalDocumentStatus {
    const row = state.documents[document];
    if (!row.mode) return 'not-configured';
    if (missing.length) return 'incomplete';
    return row.mode === 'link' || row.acceptedTemplate ? 'published' : 'incomplete';
  }

  private templateState(document: LegalDocument, state: LegalState): LegalTemplateState {
    const shipped = this.templates.shipped(document);
    const row = state.documents[document];
    const acceptedVersion = row.acceptedTemplate?.version ?? null;
    return {
      acceptedVersion,
      acceptedAt: row.acceptedAt?.toISOString() ?? null,
      availableVersion: shipped.version,
      availableDate: shipped.date,
      updateAvailable: acceptedVersion !== null && shipped.version > acceptedVersion,
    };
  }

  private render(input: RenderInput): { html: string; missing: string[] } {
    const { markdown, missing } = this.renderMarkdown(input);
    return { html: markdownToHtml(markdown), missing };
  }

  private renderMarkdown(input: RenderInput): { markdown: string; missing: string[] } {
    const source =
      input.document === 'privacy' ? composePrivacyTemplate(input.template, input.active) : input.template.main;
    const context = buildLegalContext({
      imprint: input.imprint,
      privacy: input.privacy,
      authority: input.privacy.state ? this.templates.authorities()[input.privacy.state] : undefined,
      activeModules: input.active,
      members: input.members,
      accounting: input.accounting,
      session: { idleDays: this.config.get('SESSION_IDLE_TTL_DAYS'), maxDays: this.config.get('SESSION_ABSOLUTE_TTL_DAYS') },
      asOf: input.asOf,
      templateVersion: input.template.version,
    });
    return renderTemplate(parseTemplate(source), context, {
      missing: input.preview ? (path) => `**${escapeMarkdownInline(`[fehlt: ${path}]`)}**` : undefined,
    });
  }

  private async ensureAsOf(document: LegalDocument, state: LegalState, active: readonly LegalModuleKey[], members: LegalMemberUse, accounting: LegalAccountingUse | null): Promise<string> {
    const row = state.documents[document];
    const usesMembers = document === 'privacy' && active.includes('members');
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          template: row.acceptedTemplate,
          imprint: state.imprintData,
          privacy: document === 'privacy' ? state.privacyData : null,
          authority: document === 'privacy' && state.privacyData.state ? this.templates.authorities()[state.privacyData.state] : null,
          active: document === 'privacy' ? active : null,
          memberFields: usesMembers && members.fields.length ? members.fields : undefined,
          applicationConfirmDays: usesMembers ? (members.applicationConfirmDays ?? undefined) : undefined,
          mailing: usesMembers && members.mailing ? true : undefined,
          claimIbanDays: document === 'privacy' ? accounting?.claimIbanDays : undefined,
          session: document === 'privacy' ? [this.config.get('SESSION_IDLE_TTL_DAYS'), this.config.get('SESSION_ABSOLUTE_TTL_DAYS')] : null,
        }),
      )
      .digest('hex');
    if (row.publishedHash === hash && row.asOf) return row.asOf;
    const asOf = this.today();
    await this.store.setPublished(document, hash, asOf);
    return asOf;
  }

  private async refreshAsOf(): Promise<void> {
    const state = await this.store.get();
    const { active, members, accounting } = await this.usage();
    for (const document of LEGAL_DOCUMENTS) {
      const row = state.documents[document];
      if (row.mode === 'generated' && row.acceptedTemplate && !this.missing(document, state).length) {
        await this.ensureAsOf(document, state, active, members, accounting);
      }
    }
  }

  private today(): string {
    return todayIn(this.config.get('APP_TIMEZONE'));
  }
}
