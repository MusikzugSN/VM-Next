import { Inject, Injectable } from "@nestjs/common";
import { EXITED_STATUS_KEY, FORM_CODE_LIMITS } from "@vm-web/shared";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  not,
  notExists,
  sql,
  type SQL,
} from "drizzle-orm";
import { uuidv7 } from "../common/ids/uuid-v7";
import { DATABASE, type Database } from "../db/database";
import {
  consentForms,
  consentTextVersions,
  consentTypes,
  ensembles,
  formBatches,
  importRows,
  importRuns,
  memberConsents,
  memberEnsembles,
  members,
  users,
} from "../db/schema";
import { activeAssignment } from "../members-core/member-scope";

export type BatchKind =
  "open-consents" | "ensemble" | "members" | "reissue" | "import";

export interface NewForm {
  id: string;
  codeHash: string;
  memberId: string;
  textVersions: Record<string, string>;
  issuedOn: string;
  validUntil: string;
}

export interface ConsumeInput {
  decisions: readonly {
    consentTypeId: string;
    decision: "granted" | "revoked";
  }[];
  decidedOn: string;
  form: "paper" | "form-code";
  via: "paper" | "online";
  grantedByName: string | null;
  recordedBy: string | null;
  today: string;
}

@Injectable()
export class FormsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async candidates(
    writable: SQL,
    today: string,
    filter: { ensembleId?: string; memberIds?: readonly string[] },
  ) {
    const ensembleName = sql<
      string | null
    >`(select e.name from member_ensembles me join ensembles e on e.id = me.ensemble_id where me.member_id = members.id and (me.valid_to is null or me.valid_to >= ${today}) order by e.name limit 1)`;
    return this.db
      .select({
        id: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        memberNumber: members.memberNumber,
        birthDate: members.birthDate,
        ensembleName,
      })
      .from(members)
      .where(
        and(
          writable,
          isNull(members.reducedAt),
          sql`coalesce((select h.status_key from member_status_history h where h.member_id = members.id and h.valid_from <= ${today} order by h.valid_from desc limit 1), '') <> ${EXITED_STATUS_KEY}`,
          filter.memberIds
            ? inArray(members.id, [...filter.memberIds])
            : undefined,
          filter.ensembleId
            ? sql`exists (select 1 from ${memberEnsembles} where ${memberEnsembles.memberId} = ${members.id} and ${memberEnsembles.ensembleId} = ${filter.ensembleId} and ${activeAssignment(today)})`
            : undefined,
        ),
      )
      .orderBy(
        asc(sql`coalesce(${ensembleName}, 'zzzz')`),
        asc(members.lastName),
        asc(members.firstName),
      );
  }

  async ensembleNames(ids: readonly string[] | "all") {
    return this.db
      .select({ id: ensembles.id, name: ensembles.name })
      .from(ensembles)
      .where(
        and(
          isNull(ensembles.archivedAt),
          ids === "all"
            ? undefined
            : ids.length
              ? inArray(ensembles.id, [...ids])
              : sql`false`,
        ),
      )
      .orderBy(asc(ensembles.name));
  }

  createBatch(
    batch: {
      id: string;
      kind: BatchKind;
      ensembleId: string | null;
      ensembleName: string | null;
      importRunId: string | null;
      createdBy: string;
      createdByName: string;
      pdfKey: string;
    },
    forms: readonly NewForm[],
    replaceOpen = false,
  ): Promise<void> {
    return this.db.transaction(async (tx) => {
      if (replaceOpen && forms.length)
        await tx
          .update(consentForms)
          .set({ invalidatedAt: new Date(), tokenHash: null, tokenUntil: null })
          .where(
            and(
              inArray(
                consentForms.memberId,
                forms.map((f) => f.memberId),
              ),
              isNull(consentForms.usedAt),
              isNull(consentForms.invalidatedAt),
            ),
          );
      await tx.insert(formBatches).values({ ...batch, count: forms.length });
      if (forms.length)
        await tx
          .insert(consentForms)
          .values(forms.map((f) => ({ ...f, batchId: batch.id })));
    });
  }

  async batch(batchId: string, writable: SQL) {
    const [row] = await this.db
      .select()
      .from(formBatches)
      .where(and(eq(formBatches.id, batchId), this.onlyWritable(writable)));
    return row;
  }

  private onlyWritable(writable: SQL): SQL {
    return notExists(
      this.db
        .select({ id: consentForms.id })
        .from(consentForms)
        .innerJoin(members, eq(members.id, consentForms.memberId))
        .where(
          and(sql`${consentForms.batchId} = ${formBatches.id}`, not(writable)),
        ),
    );
  }

  async batches(today: string, writable: SQL) {
    const count = (condition: SQL) =>
      sql<number>`(select count(*) from consent_forms f where f.batch_id = form_batches.id and ${condition})`;
    return this.db
      .select({
        batch: formBatches,
        returned: count(sql`f.used_at is not null`),
        expired: count(
          sql`f.used_at is null and (f.valid_until < ${today} or f.invalidated_at is not null or f.failed_attempts >= ${FORM_CODE_LIMITS.maxAttempts})`,
        ),
      })
      .from(formBatches)
      .where(this.onlyWritable(writable))
      .orderBy(desc(formBatches.createdAt))
      .limit(20);
  }

  async recent(visible: SQL) {
    const rows = await this.db
      .select({
        id: consentForms.id,
        memberId: members.id,
        firstName: members.firstName,
        lastName: members.lastName,
        usedAt: consentForms.usedAt,
        usedVia: consentForms.usedVia,
      })
      .from(consentForms)
      .innerJoin(members, eq(members.id, consentForms.memberId))
      .where(and(isNotNull(consentForms.usedAt), visible))
      .orderBy(desc(consentForms.usedAt))
      .limit(10);
    const ids = rows.map((r) => r.id);
    const events = ids.length
      ? await this.db
          .select({
            formId: memberConsents.formId,
            decision: memberConsents.decision,
            typeName: consentTypes.name,
            grantedBy: memberConsents.grantedByName,
            recordedBy: users.name,
          })
          .from(memberConsents)
          .innerJoin(
            consentTypes,
            eq(consentTypes.id, memberConsents.consentTypeId),
          )
          .leftJoin(users, eq(users.id, memberConsents.recordedBy))
          .where(inArray(memberConsents.formId, ids))
          .orderBy(asc(consentTypes.position), asc(consentTypes.name))
      : [];
    return rows.map((r) => ({
      ...r,
      events: events.filter((e) => e.formId === r.id),
    }));
  }

  async openForms(
    memberIds: readonly string[],
    today: string,
  ): Promise<string[]> {
    if (!memberIds.length) return [];
    const rows = await this.db
      .selectDistinct({ memberId: consentForms.memberId })
      .from(consentForms)
      .where(
        and(
          inArray(consentForms.memberId, [...memberIds]),
          isNull(consentForms.usedAt),
          isNull(consentForms.invalidatedAt),
          sql`${consentForms.validUntil} >= ${today}`,
        ),
      );
    return rows.map((r) => r.memberId);
  }

  async byCodeHash(codeHash: string) {
    const [row] = await this.db
      .select({
        form: consentForms,
        member: {
          id: members.id,
          firstName: members.firstName,
          lastName: members.lastName,
          memberNumber: members.memberNumber,
          birthDate: members.birthDate,
          accountUserId: members.accountUserId,
        },
      })
      .from(consentForms)
      .innerJoin(members, eq(members.id, consentForms.memberId))
      .where(eq(consentForms.codeHash, codeHash));
    return row;
  }

  async reserveAttempt(formId: string, max: number): Promise<number | null> {
    return this.db.transaction(async (tx) => {
      const [result] = await tx
        .update(consentForms)
        .set({ failedAttempts: sql`${consentForms.failedAttempts} + 1` })
        .where(
          and(
            eq(consentForms.id, formId),
            lt(consentForms.failedAttempts, max),
          ),
        );
      if (!result.affectedRows) return null;
      const [row] = await tx
        .select({ failedAttempts: consentForms.failedAttempts })
        .from(consentForms)
        .where(eq(consentForms.id, formId));
      return row?.failedAttempts ?? max;
    });
  }

  async releaseAttempt(formId: string): Promise<void> {
    await this.db
      .update(consentForms)
      .set({
        failedAttempts: sql`greatest(${consentForms.failedAttempts} - 1, 0)`,
      })
      .where(eq(consentForms.id, formId));
  }

  async setToken(
    formId: string,
    tokenHash: string,
    until: Date,
  ): Promise<void> {
    await this.db
      .update(consentForms)
      .set({ tokenHash, tokenUntil: until })
      .where(eq(consentForms.id, formId));
  }

  async invalidate(formId: string): Promise<boolean> {
    const [result] = await this.db
      .update(consentForms)
      .set({ invalidatedAt: new Date(), tokenHash: null, tokenUntil: null })
      .where(
        and(
          eq(consentForms.id, formId),
          isNull(consentForms.usedAt),
          isNull(consentForms.invalidatedAt),
        ),
      );
    return result.affectedRows > 0;
  }

  consume(
    formId: string,
    input: ConsumeInput,
  ): Promise<"consumed" | "not-usable"> {
    return this.db.transaction(async (tx) => {
      const [form] = await tx
        .select()
        .from(consentForms)
        .where(eq(consentForms.id, formId))
        .for("update");
      if (
        !form ||
        form.usedAt ||
        form.invalidatedAt ||
        form.failedAttempts >= 5 ||
        form.validUntil < input.today
      )
        return "not-usable";
      const typeIds = input.decisions.map((d) => d.consentTypeId);
      if (typeIds.length) {
        const versions = await tx
          .select({
            id: consentTextVersions.id,
            typeId: consentTextVersions.consentTypeId,
            validFrom: consentTextVersions.validFrom,
          })
          .from(consentTextVersions)
          .innerJoin(
            consentTypes,
            eq(consentTypes.id, consentTextVersions.consentTypeId),
          )
          .where(
            and(
              inArray(consentTextVersions.consentTypeId, typeIds),
              isNull(consentTypes.archivedAt),
            ),
          )
          .orderBy(asc(consentTextVersions.validFrom));
        const values = [];
        for (const decision of input.decisions) {
          const own = versions.filter(
            (v) => v.typeId === decision.consentTypeId,
          );
          const printed = own.find(
            (v) => v.id === form.textVersions[decision.consentTypeId],
          );
          const version =
            printed ??
            [...own].reverse().find((v) => v.validFrom <= input.decidedOn) ??
            own[0];
          if (!version) continue;
          values.push({
            id: uuidv7(),
            memberId: form.memberId,
            consentTypeId: decision.consentTypeId,
            textVersionId: version.id,
            decision: decision.decision,
            form: input.form,
            decidedOn: input.decidedOn,
            grantedByName: input.grantedByName,
            recordedBy: input.recordedBy,
            formId: form.id,
          });
        }
        if (values.length) await tx.insert(memberConsents).values(values);
      }
      await tx
        .update(consentForms)
        .set({
          usedAt: new Date(),
          usedVia: input.via,
          tokenHash: null,
          tokenUntil: null,
        })
        .where(eq(consentForms.id, form.id));
      return "consumed";
    });
  }

  async staleBatchFiles(before: Date) {
    return this.db
      .select({ id: formBatches.id, pdfKey: formBatches.pdfKey })
      .from(formBatches)
      .where(
        and(isNotNull(formBatches.pdfKey), lt(formBatches.createdAt, before)),
      );
  }

  async clearPdf(batchId: string): Promise<void> {
    await this.db
      .update(formBatches)
      .set({ pdfKey: null })
      .where(eq(formBatches.id, batchId));
  }

  async importedMemberIds(runId: string): Promise<string[]> {
    const rows = await this.db
      .select({ memberId: importRows.memberId })
      .from(importRows)
      .innerJoin(importRuns, eq(importRuns.id, importRows.runId))
      .where(
        and(
          eq(importRows.runId, runId),
          eq(importRuns.mode, "create"),
          eq(importRuns.state, "committed"),
          isNotNull(importRows.memberId),
        ),
      );
    return rows.map((r) => r.memberId as string);
  }

  async userName(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId));
    return row?.name ?? null;
  }
}
