import { Inject, Injectable } from "@nestjs/common";
import {
  addDays,
  ageOn,
  DATA_QUALITY_KINDS,
  DEADLINE_WINDOW_DAYS,
  EXITED_STATUS_KEY,
  isMinorOn,
  memberMasterFieldsSchema,
  latestPerType,
  qualificationStateOn,
  REQUIRED_MEMBER_FIELDS,
  totalTasks,
  violationGroupOf,
  type ChecksSummaryResponse,
  type DataQualityKind,
  type DataQualityResponse,
  type DeadlinesResponse,
  type MemberNavCountsResponse,
} from "@vm-web/shared";
import type { AccessContext } from "../access/access-context";
import { ProblemException } from "../common/problem-details/problem.exception";
import type { SQL } from "drizzle-orm";
import { members } from "../db/schema";
import { ConsentRepository } from "../members-core/consents/consent.repository";
import { StatuteService } from "../member-settings/statute.service";
import { MemberScopeService } from "../members-core/member-scope.service";
import { MembershipsService } from "../memberships/memberships.service";
import { HonorsService } from "../honors/honors.service";
import { ApplicationsRepository } from "../join/applications.repository";
import { ChangeRequestsService } from "../privacy/change-requests.service";
import { ChecksRepository } from "./checks.repository";

const emailSchema = memberMasterFieldsSchema.shape.email;

@Injectable()
export class ChecksService {
  constructor(
    @Inject(ChecksRepository) private readonly repo: ChecksRepository,
    @Inject(MembershipsService)
    private readonly memberships: MembershipsService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(ConsentRepository) private readonly consents: ConsentRepository,
    @Inject(ApplicationsRepository)
    private readonly applications: ApplicationsRepository,
    @Inject(ChangeRequestsService)
    private readonly changes: ChangeRequestsService,
    @Inject(HonorsService) private readonly honors: HonorsService,
  ) {}

  async summary(access: AccessContext): Promise<ChecksSummaryResponse> {
    const mayWrite = access.anyEnsemble.has("member.write");
    const mayApplications = access.has("member.applications");
    if (!mayWrite && !mayApplications) throw ProblemException.forbidden();
    const requests = {
      applications: mayApplications
        ? await this.applications.countOpen()
        : null,
      changes: mayWrite
        ? (await this.changes.inbox(access, { type: "change", state: "open" }))
            .counts.open
        : null,
    };
    if (!mayWrite)
      return {
        requests,
        violations: null,
        dataQuality: null,
        deadlines: null,
        honors: null,
        forms: null,
      };
    const year = Number(this.scope.today().slice(0, 4));
    const [yearEnd, quality, deadlines, due, proposals, forms] =
      await Promise.all([
        this.memberships.yearEnd(access),
        this.dataQuality(access),
        this.deadlines(access),
        this.honors.due(access, year),
        this.honors.proposals(access, year),
        this.formTasks(access),
      ]);
    const dueWritable = due.items.filter((i) => i.canWrite);
    const violations = {
      active: yearEnd.active,
      activeFrom: yearEnd.activeFrom,
      referenceDay: yearEnd.referenceDay,
      limit: { current: 0, upcoming: 0 },
      model: { current: 0, upcoming: 0 },
      proof: { current: 0, upcoming: 0 },
    };
    for (const item of yearEnd.items)
      violations[violationGroupOf(item.kind)][
        item.current ? "current" : "upcoming"
      ] += 1;
    const dataQuality = Object.fromEntries(
      DATA_QUALITY_KINDS.map((kind) => [
        kind,
        quality.items.filter((i) => i.kind === kind).length,
      ]),
    ) as Record<DataQualityKind, number>;
    return {
      requests,
      violations,
      dataQuality,
      deadlines: {
        expired: deadlines.items.filter((i) => i.state === "expired").length,
        expiring: deadlines.items.filter((i) => i.state === "expiring").length,
      },
      honors: {
        year,
        due: dueWritable.length,
        withoutConsent: dueWritable.filter((i) => i.consent === "missing")
          .length,
        proposals: proposals.items.filter(
          (i) => i.canWrite && i.state === "open",
        ).length,
      },
      forms,
    };
  }

  private async formTasks(
    access: AccessContext,
  ): Promise<{ open: number; expired: number }> {
    const latest = await this.repo.latestForms(
      this.scope.condition(access, "member.write", members.id),
      this.scope.today(),
      EXITED_STATUS_KEY,
    );
    const expired = latest
      .filter((f) => f.state === "expired")
      .map((f) => f.memberId);
    const typeIds = (await this.consents.types())
      .filter((t) => t.archivedAt === null)
      .map((t) => t.id);
    const decided = new Map<string, number>();
    for (const d of await this.consents.latestDecisions(expired, typeIds))
      decided.set(d.memberId, (decided.get(d.memberId) ?? 0) + 1);
    return {
      open: latest.length - expired.length,
      expired: expired.filter((id) => (decided.get(id) ?? 0) < typeIds.length)
        .length,
    };
  }

  async navCounts(access: AccessContext): Promise<MemberNavCountsResponse> {
    if (
      !access.anyEnsemble.has("member.write") &&
      !access.has("member.applications")
    )
      return { tasks: null };
    return { tasks: totalTasks(await this.summary(access)) };
  }

  async dataQuality(access: AccessContext): Promise<DataQualityResponse> {
    this.assertWrite(access);
    return {
      items: await this.qualityItems(
        this.scope.condition(access, "member.write", members.id),
      ),
    };
  }

  async qualityItems(condition: SQL): Promise<DataQualityResponse["items"]> {
    const today = this.scope.today();
    const rows = await this.repo.qualityRows(
      condition,
      today,
      EXITED_STATUS_KEY,
    );
    const typeIds = (await this.consents.types())
      .filter((t) => t.archivedAt === null)
      .map((t) => t.id);
    const decided = new Set(
      (
        await this.consents.latestDecisions(
          rows.map((r) => r.id),
          typeIds,
        )
      ).map((d) => `${d.memberId}/${d.consentTypeId}`),
    );
    const items: DataQualityResponse["items"] = [];
    for (const row of rows) {
      const member = { id: row.id, name: `${row.firstName} ${row.lastName}` };
      const missing = REQUIRED_MEMBER_FIELDS.filter((field) => !row[field]);
      if (missing.length)
        items.push({
          id: `missing-fields.${row.id}`,
          kind: "missing-fields",
          member,
          fields: missing,
          target: "master-data",
        });
      if (row.email && !emailSchema.safeParse(row.email).success)
        items.push({
          id: `invalid-email.${row.id}`,
          kind: "invalid-email",
          member,
          fields: [],
          target: "master-data",
        });
      if (isMinorOn(row.birthDate, today) && Number(row.guardians) === 0)
        items.push({
          id: `minor-without-guardian.${row.id}`,
          kind: "minor-without-guardian",
          member,
          fields: [],
          target: "master-data",
        });
      if (!Number(row.hasMembership))
        items.push({
          id: `no-membership.${row.id}`,
          kind: "no-membership",
          member,
          fields: [],
          target: "membership",
        });
      if (typeIds.some((typeId) => !decided.has(`${row.id}/${typeId}`)))
        items.push({
          id: `open-consents.${row.id}`,
          kind: "open-consents",
          member,
          fields: [],
          target: "privacy",
        });
    }
    return items;
  }

  async deadlines(access: AccessContext): Promise<DeadlinesResponse> {
    this.assertWrite(access);
    return {
      items: await this.deadlineItems(
        access,
        this.scope.condition(access, "member.write", members.id),
      ),
    };
  }

  async deadlineItems(
    access: AccessContext,
    writable: SQL,
  ): Promise<DeadlinesResponse["items"]> {
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const rows = await this.repo.proofRows(
      writable,
      today,
      addDays(today, DEADLINE_WINDOW_DAYS),
      EXITED_STATUS_KEY,
    );
    const qualifications = latestPerType(
      await this.repo.qualificationRows(writable, today, EXITED_STATUS_KEY),
      (r) => `${r.memberId}.${r.typeId}`,
    ).flatMap((row) => {
      const state = qualificationStateOn(
        row.validUntil,
        row.reminderMonths,
        today,
      );
      if (state === "valid" || !row.validUntil) return [];
      return [
        {
          id: `qualification.${row.memberId}.${row.typeId}`,
          kind: "qualification" as const,
          member: {
            id: row.memberId,
            name: `${row.firstName} ${row.lastName}`,
          },
          label: row.typeName,
          dueOn: row.validUntil,
          state,
          target: "honors" as const,
        },
      ];
    });
    const criminal = access.has("member.criminal-record")
      ? (
          await this.repo.criminalRecordRows(
            writable,
            today,
            addDays(today, DEADLINE_WINDOW_DAYS),
            EXITED_STATUS_KEY,
          )
        ).map((row) => ({
          id: `criminal-record.${row.memberId}`,
          kind: "criminal-record" as const,
          member: {
            id: row.memberId,
            name: `${row.firstName} ${row.lastName}`,
          },
          label: null,
          dueOn: row.resubmitOn,
          state:
            row.resubmitOn < today
              ? ("expired" as const)
              : ("expiring" as const),
          target: "honors" as const,
        }))
      : [];
    const proofs = rows.flatMap((row) => {
      if (!row.proofUntil) return [];
      if (
        row.birthDate &&
        ageOn(row.birthDate, today) >= content.ageLimits.trainingUntil
      )
        return [];
      return [
        {
          id: `training-proof.${row.id}`,
          kind: "training-proof" as const,
          member: { id: row.id, name: `${row.firstName} ${row.lastName}` },
          label: null,
          dueOn: row.proofUntil,
          state:
            row.proofUntil < today
              ? ("expired" as const)
              : ("expiring" as const),
          target: "membership" as const,
        },
      ];
    });
    return [...proofs, ...qualifications, ...criminal].sort((a, b) =>
      a.dueOn.localeCompare(b.dueOn),
    );
  }

  private assertWrite(access: AccessContext): void {
    if (!access.anyEnsemble.has("member.write"))
      throw ProblemException.forbidden();
  }
}
