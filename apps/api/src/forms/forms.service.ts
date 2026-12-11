import {
  Inject,
  Injectable,
  OnModuleInit,
  StreamableFile,
} from "@nestjs/common";
import {
  addDays,
  ageOn,
  CONSENT_SELF_AGE,
  FORM_BATCH_LIMITS,
  FORM_CODE_LIMITS,
  type FormBatchCheckResponse,
  type FormLookupResponse,
  type FormsOverviewResponse,
  type FormState,
  type InvalidateFormResponse,
  type IssueBatchBody,
  type IssueBatchResponse,
  type RecordPaperBody,
} from "@vm-web/shared";
import type { AccessContext } from "../access/access-context";
import type { AccessUser } from "../access/access.repository";
import { uuidv7 } from "../common/ids/uuid-v7";
import { ProblemException } from "../common/problem-details/problem.exception";
import { AppConfig } from "../config/app-config.service";
import { members } from "../db/schema";
import { LegalService } from "../legal/legal.service";
import { JoinSettingsService } from "../member-settings/join-settings.service";
import { StatuteService } from "../member-settings/statute.service";
import { AuditRecorder } from "../members-core/audit/audit-recorder";
import { ConsentRepository } from "../members-core/consents/consent.repository";
import { DocumentService } from "../members-core/documents/document.service";
import { MemberScopeService } from "../members-core/member-scope.service";
import { AccountRepository } from "../privacy/account.repository";
import { MaintenanceService } from "../privacy/maintenance.service";
import { MemberConsentsService } from "../privacy/member-consents.service";
import { PrivacyRepository } from "../privacy/privacy.repository";
import { FILE_STORAGE, type IFileStorage } from "../storage/file-storage";
import { streamToBuffer } from "../storage/stream-utils";
import {
  createFormDocument,
  drawApplication,
  drawConsentForm,
  drawNotice,
  type Branding,
} from "./form-documents";
import { hashSecret, newFormCode } from "./form-codes";
import { FORM_TEXTS } from "./form-texts";
import {
  FormsRepository,
  type BatchKind,
  type NewForm,
} from "./forms.repository";

const PDF_KEEP_DAYS = FORM_CODE_LIMITS.validDays;

type FormRow = NonNullable<Awaited<ReturnType<FormsRepository["byCodeHash"]>>>;

export function formState(form: FormRow["form"], today: string): FormState {
  if (form.usedAt) return "used";
  if (form.invalidatedAt) return "invalidated";
  if (form.failedAttempts >= FORM_CODE_LIMITS.maxAttempts) return "locked";
  if (form.validUntil < today) return "expired";
  return "open";
}

@Injectable()
export class FormsService implements OnModuleInit {
  constructor(
    @Inject(FormsRepository) private readonly repo: FormsRepository,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(MemberConsentsService)
    private readonly memberConsents: MemberConsentsService,
    @Inject(PrivacyRepository) private readonly privacy: PrivacyRepository,
    @Inject(AccountRepository) private readonly accounts: AccountRepository,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(LegalService) private readonly legal: LegalService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(JoinSettingsService) private readonly join: JoinSettingsService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
    @Inject(MaintenanceService)
    private readonly maintenance: MaintenanceService,
    @Inject(FILE_STORAGE) private readonly storage: IFileStorage,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    this.maintenance.register("formPdfsRemoved", (today) =>
      this.removeStalePdfs(today),
    );
  }

  async overview(access: AccessContext): Promise<FormsOverviewResponse> {
    this.assertWriter(access);
    const today = this.scope.today();
    const writable = this.scope.condition(access, "member.write", members.id);
    const [batches, recent, open, ensembles] = await Promise.all([
      this.repo.batches(today, writable),
      this.repo.recent(writable),
      this.openConsentMembers(access, today),
      this.repo.ensembleNames(
        access.isAdmin ? "all" : access.ensemblesWith("member.write"),
      ),
    ]);
    return {
      batches: batches.map(({ batch, returned, expired }) => ({
        id: batch.id,
        createdAt: batch.createdAt.toISOString(),
        kind:
          batch.kind === "reissue"
            ? "members"
            : (batch.kind as
                "open-consents" | "ensemble" | "members" | "import"),
        ensembleName: batch.ensembleName,
        createdBy: batch.createdByName,
        count: batch.count,
        returned: Number(returned),
        expired: Number(expired),
        pdfAvailable: !!batch.pdfKey,
      })),
      recent: recent.map((r) => ({
        memberId: r.memberId,
        name: `${r.firstName} ${r.lastName}`,
        via: r.usedVia === "online" ? "online" : "paper",
        granted: r.events
          .filter((e) => e.decision === "granted")
          .map((e) => e.typeName),
        grantedBy: r.events.find((e) => e.grantedBy)?.grantedBy ?? null,
        recordedBy: r.events.find((e) => e.recordedBy)?.recordedBy ?? null,
        at: (r.usedAt as Date).toISOString(),
      })),
      openConsents: open.length,
      ensembles,
      today,
    };
  }

  async issue(
    access: AccessContext,
    user: AccessUser,
    body: IssueBatchBody,
    kind: BatchKind = body.kind,
  ): Promise<IssueBatchResponse> {
    this.assertWriter(access);
    const today = this.scope.today();
    let chosen: Awaited<ReturnType<FormsRepository["candidates"]>>;
    let ensembleName: string | null = null;
    if (body.kind === "open-consents")
      chosen = await this.openConsentMembers(access, today);
    else if (body.kind === "ensemble") {
      if (
        !access.isAdmin &&
        !access.ensemblesWith("member.write").includes(body.ensembleId)
      )
        throw ProblemException.forbidden();
      chosen = await this.repo.candidates(this.writable(access), today, {
        ensembleId: body.ensembleId,
      });
      ensembleName =
        (await this.repo.ensembleNames([body.ensembleId]))[0]?.name ?? null;
    } else if (body.kind === "import") {
      const memberIds = await this.repo.importedMemberIds(body.importRunId);
      if (!memberIds.length) throw ProblemException.notFound();
      chosen = await this.repo.candidates(this.writable(access), today, {
        memberIds,
      });
    } else {
      chosen = await this.repo.candidates(this.writable(access), today, {
        memberIds: body.memberIds,
      });
      if (chosen.length !== new Set(body.memberIds).size)
        throw ProblemException.notFound();
    }
    if (chosen.length === 0)
      throw ProblemException.validation(
        [{ path: "/body/kind", code: "too_small" }],
        "No member to issue a form for",
      );
    if (chosen.length > FORM_BATCH_LIMITS.members)
      throw ProblemException.validation(
        [{ path: "/body/kind", code: "too_big" }],
        "Too many members for one batch",
      );

    const types = await this.currentTypes(today);
    const textVersions = Object.fromEntries(
      types.map((t) => [t.id, t.versionId]),
    );
    const textsFrom = types.reduce<string | null>(
      (max, t) => (max === null || t.validFrom > max ? t.validFrom : max),
      null,
    );
    const validUntil = addDays(today, FORM_CODE_LIMITS.validDays);
    const notice = await this.legal.privacyMarkdown();
    const { doc, fonts } = await createFormDocument(FORM_TEXTS.consent.title);
    const branding: Branding = {
      ...(await this.documents.branding(doc)),
      address: null,
    };
    const forms: NewForm[] = [];
    for (const member of chosen) {
      const code = newFormCode();
      forms.push({
        id: uuidv7(),
        codeHash: hashSecret(code),
        memberId: member.id,
        textVersions,
        issuedOn: today,
        validUntil,
      });
      drawConsentForm(
        doc,
        fonts,
        branding,
        {
          member: {
            name: `${member.firstName} ${member.lastName}`,
            memberNumber: member.memberNumber,
          },
          code,
          url: this.codeUrl(code),
          shortAddress: this.codeUrl(null),
          issuedOn: today,
          validUntil,
          validDays: FORM_CODE_LIMITS.validDays,
          textsFrom,
          types: types.map((t) => ({ name: t.name, text: t.text })),
        },
        today,
      );
      if (notice) drawNotice(doc, fonts, branding, notice);
    }
    const batchId = uuidv7();
    const pdfKey = `forms/${batchId}.pdf`;
    await this.storage.write(pdfKey, Buffer.from(await doc.save()));
    try {
      await this.repo.createBatch(
        {
          id: batchId,
          kind,
          ensembleId: body.kind === "ensemble" ? body.ensembleId : null,
          ensembleName,
          createdBy: user.id,
          createdByName: user.name,
          pdfKey,
        },
        forms,
        body.kind === "members" && !!body.replaceOpen,
      );
    } catch (error) {
      await this.storage.delete(pdfKey);
      throw error;
    }
    this.audit.subjects(chosen.map((m) => m.id));
    return { batchId, count: forms.length };
  }

  async checkBatch(
    access: AccessContext,
    memberIds: readonly string[],
  ): Promise<FormBatchCheckResponse> {
    this.assertWriter(access);
    const today = this.scope.today();
    const eligible = (
      await this.repo.candidates(this.writable(access), today, { memberIds })
    ).map((m) => m.id);
    return {
      eligible,
      withOpenForm: eligible.length
        ? await this.repo.openForms(eligible, today)
        : [],
    };
  }

  async batchPdf(
    access: AccessContext,
    batchId: string,
  ): Promise<StreamableFile> {
    this.assertWriter(access);
    const batch = await this.repo.batch(
      batchId,
      this.scope.condition(access, "member.write", members.id),
    );
    if (!batch?.pdfKey) throw ProblemException.notFound();
    const bytes = await streamToBuffer(await this.storage.read(batch.pdfKey));
    return new StreamableFile(bytes, {
      type: "application/pdf",
      disposition: `attachment; filename="${FORM_TEXTS.batchFile(batch.createdAt.toISOString().slice(0, 10))}"`,
    });
  }

  async privacyNotice(access: AccessContext): Promise<StreamableFile> {
    this.assertWriter(access);
    const markdown = await this.legal.privacyMarkdown();
    if (!markdown)
      throw ProblemException.conflict(
        "privacy-notice-unavailable",
        "Generated privacy policy is not complete",
      );
    const { doc, fonts } = await createFormDocument(FORM_TEXTS.notice.title);
    drawNotice(
      doc,
      fonts,
      { ...(await this.documents.branding(doc)), address: null },
      markdown,
    );
    return new StreamableFile(Buffer.from(await doc.save()), {
      type: "application/pdf",
      disposition: `attachment; filename="${FORM_TEXTS.notice.file}"`,
    });
  }

  async blankApplication(access: AccessContext): Promise<StreamableFile> {
    this.assertWriter(access);
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const versions = await this.statute.versions();
    const current = versions.items
      .filter((v) => v.validFrom <= today)
      .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
    const types = await this.currentTypes(today);
    const { doc, fonts } = await createFormDocument(
      FORM_TEXTS.application.title,
    );
    drawApplication(
      doc,
      fonts,
      { ...(await this.documents.branding(doc)), address: null },
      {
        onlineUrl: (await this.join.enabled()) ? this.join.publicUrl() : null,
        statuteFrom: current?.validFrom ?? null,
        models: content.models.map((m) => ({
          name: m.name,
          annualFeeCents: m.annualFeeCents,
          feeIsMinimum: m.feeIsMinimum,
        })),
        consents: types.map((t) => ({ name: t.name, text: t.text })),
        today,
      },
    );
    return new StreamableFile(Buffer.from(await doc.save()), {
      type: "application/pdf",
      disposition: `attachment; filename="${FORM_TEXTS.application.file}"`,
    });
  }

  async lookup(
    access: AccessContext,
    code: string,
  ): Promise<FormLookupResponse> {
    this.assertWriter(access);
    const row = await this.writableForm(access, code);
    const today = this.scope.today();
    const age = row.member.birthDate
      ? ageOn(row.member.birthDate, today)
      : null;
    const items = await this.memberConsents.items(row.member.id);
    const versions = await this.consents.textVersions();
    const printed = versions.filter((v) =>
      Object.values(row.form.textVersions).includes(v.id),
    );
    return {
      code,
      state: formState(row.form, today),
      issuedOn: row.form.issuedOn,
      validUntil: row.form.validUntil,
      textsFrom: printed.reduce<string | null>(
        (max, v) => (max === null || v.validFrom > max ? v.validFrom : max),
        null,
      ),
      member: {
        id: row.member.id,
        name: `${row.member.firstName} ${row.member.lastName}`,
        memberNumber: row.member.memberNumber,
        age,
        needsGuardian: age !== null && age < CONSENT_SELF_AGE,
      },
      guardians: await this.privacy.guardianNames(row.member.id),
      types: items.map((i) => ({
        id: i.type.id,
        name: i.type.name,
        current: i.state,
      })),
      today,
    };
  }

  async recordPaper(
    access: AccessContext,
    user: AccessUser,
    code: string,
    body: RecordPaperBody,
  ): Promise<FormLookupResponse> {
    const row = await this.writableForm(access, code);
    const decisions = body.decisions
      .filter((d) => d.decision !== null)
      .map((d) => ({
        consentTypeId: d.consentTypeId,
        decision:
          d.decision === "yes" ? ("granted" as const) : ("revoked" as const),
      }));
    const before = await this.memberConsents.items(row.member.id);
    if (
      decisions.some((d) => !before.some((b) => b.type.id === d.consentTypeId))
    )
      throw ProblemException.validation([
        { path: "/body/decisions", code: "invalid_value" },
      ]);
    if (body.receivedOn > this.scope.today())
      throw ProblemException.validation([
        { path: "/body/receivedOn", code: "too_big" },
      ]);
    if (body.receivedOn < row.form.issuedOn)
      throw ProblemException.validation([
        { path: "/body/receivedOn", code: "too_small" },
      ]);
    const underAge =
      row.member.birthDate !== null &&
      ageOn(row.member.birthDate, body.receivedOn) < CONSENT_SELF_AGE;
    if (underAge && decisions.length && !body.grantedBy)
      throw ProblemException.validation(
        [{ path: "/body/grantedBy", code: "too_small" }],
        "Guardian required below 16",
      );
    const result = await this.repo.consume(row.form.id, {
      decisions,
      decidedOn: body.receivedOn,
      form: "paper",
      via: "paper",
      grantedByName: body.grantedBy,
      recordedBy: user.id,
      today: this.scope.today(),
    });
    if (result === "not-usable")
      throw ProblemException.conflict(
        "form-code-invalid",
        "Form already used, invalidated or expired",
      );
    await this.afterDecisions(row.member.id, before, decisions, (change) =>
      this.audit.change(change),
    );
    return this.lookup(access, code);
  }

  async invalidate(
    access: AccessContext,
    user: AccessUser,
    code: string,
    reissue: boolean,
  ): Promise<InvalidateFormResponse> {
    const row = await this.writableForm(access, code);
    if (row.form.usedAt || row.form.invalidatedAt)
      throw ProblemException.conflict(
        "form-code-invalid",
        "Form already used or invalidated",
      );
    const issued = reissue
      ? await this.issue(
          access,
          user,
          { kind: "members", memberIds: [row.member.id] },
          "reissue",
        )
      : null;
    if (!(await this.repo.invalidate(row.form.id)))
      throw ProblemException.conflict(
        "form-code-invalid",
        "Form already used or invalidated",
      );
    this.audit.change({
      field: "form",
      oldValue: "open",
      newValue: "invalidated",
      memberId: row.member.id,
    });
    return { batchId: issued?.batchId ?? null };
  }

  async afterDecisions(
    memberId: string,
    before: Awaited<ReturnType<MemberConsentsService["items"]>>,
    decisions: readonly {
      consentTypeId: string;
      decision: "granted" | "revoked";
    }[],
    record: (change: {
      field: string;
      oldValue: string | null;
      newValue: string | null;
      memberId: string;
    }) => void,
  ): Promise<void> {
    for (const decision of decisions) {
      const item = before.find((b) => b.type.id === decision.consentTypeId);
      if (!item) continue;
      record({
        field: `consent.${item.type.name}`,
        oldValue: item.state,
        newValue: decision.decision,
        memberId,
      });
      if (
        decision.decision === "revoked" &&
        item.type.effects.includes("account-access")
      ) {
        if ((await this.accounts.lock(memberId)) === "locked")
          record({
            field: "account.status",
            oldValue: "active",
            newValue: "blocked",
            memberId,
          });
      }
    }
  }

  async currentTypes(today: string) {
    const [types, versions] = await Promise.all([
      this.consents.types(),
      this.consents.textVersions(),
    ]);
    return types
      .filter((t) => t.archivedAt === null)
      .flatMap((t) => {
        const own = versions.filter((v) => v.consentTypeId === t.id);
        const current =
          [...own].reverse().find((v) => v.validFrom <= today) ?? own[0];
        return current
          ? [
              {
                id: t.id,
                name: t.name,
                effects: t.effects,
                versionId: current.id,
                validFrom: current.validFrom,
                text: current.text,
              },
            ]
          : [];
      });
  }

  codeUrl(code: string | null): string {
    const base = this.config.get("PUBLIC_BASE_URL").replace(/\/+$/, "");
    return code
      ? `${base}/einwilligung/${code}`
      : `${base.replace(/^https?:\/\//, "")}/einwilligung`;
  }

  private async openConsentMembers(access: AccessContext, today: string) {
    const candidates = await this.repo.candidates(
      this.writable(access),
      today,
      {},
    );
    const types = (await this.consents.types()).filter(
      (t) => t.archivedAt === null,
    );
    if (!types.length) return [];
    const latest = await this.consents.allLatest(types.map((t) => t.id));
    const decided = new Map<string, number>();
    for (const row of latest)
      decided.set(row.memberId, (decided.get(row.memberId) ?? 0) + 1);
    const withOpenForm = new Set(
      await this.repo.openForms(
        candidates.map((c) => c.id),
        today,
      ),
    );
    return candidates.filter(
      (c) => (decided.get(c.id) ?? 0) < types.length && !withOpenForm.has(c.id),
    );
  }

  private writable(access: AccessContext) {
    return this.scope.condition(access, "member.write", members.id);
  }

  private async writableForm(
    access: AccessContext,
    code: string,
  ): Promise<FormRow> {
    this.assertWriter(access);
    const row = await this.repo.byCodeHash(hashSecret(code));
    if (!row) throw ProblemException.notFound();
    const visible = await this.repo.candidates(
      this.writable(access),
      this.scope.today(),
      { memberIds: [row.member.id] },
    );
    if (!visible.length) throw ProblemException.notFound();
    return row;
  }

  private assertWriter(access: AccessContext): void {
    if (!access.anyEnsemble.has("member.write"))
      throw ProblemException.forbidden();
  }

  private async removeStalePdfs(today: string): Promise<number> {
    const before = new Date(`${addDays(today, -PDF_KEEP_DAYS)}T00:00:00Z`);
    const stale = await this.repo.staleBatchFiles(before);
    for (const batch of stale) {
      if (batch.pdfKey) await this.storage.delete(batch.pdfKey);
      await this.repo.clearPdf(batch.id);
    }
    return stale.length;
  }
}
