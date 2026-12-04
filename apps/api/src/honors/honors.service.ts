import { Inject, Injectable, StreamableFile } from '@nestjs/common';
import {
  ruleReachedOn,
  yearOf,
  type AddMemberHonorBody,
  type AwardHonorsBody,
  type DecideProposalBody,
  type HonorAwarder,
  type HonorDueItem,
  type HonorNames,
  type HonorProposalItem,
  type HonorRule,
  type HonorRulesContent,
  type HonorsAwardedResponse,
  type HonorsDueResponse,
  type HonorsExportQuery,
  type HonorsProposalsResponse,
  type MemberHonorsResponse,
  type StatuteContent,
} from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { ProblemException } from '../common/problem-details/problem.exception';
import { members } from '../db/schema';
import { HonorRulesService } from '../member-settings/honor-rules.service';
import { QualificationTypesRepository } from '../member-settings/qualification-types.repository';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { ConsentGate } from '../members-core/consents/consent-gate.service';
import { DocumentService } from '../members-core/documents/document.service';
import { HonorFactsRepository, type MemberFactsRow } from '../members-core/honor-facts.repository';
import { honorFactsOf, isExitedOn } from '../members-core/honor-facts';
import { MemberScopeService } from '../members-core/member-scope.service';
import { HONOR_EXPORT_TEXTS } from './honor-export-texts';
import { HonorsRepository } from './honors.repository';

type ConsentState = HonorDueItem['consent'];

interface Evaluation {
  rows: MemberFactsRow[];
  rules: HonorRulesContent;
  content: StatuteContent;
  writable: Set<string>;
  consent: Set<string>;
}

function fullName(row: { firstName: string; lastName: string }): string {
  return `${row.firstName} ${row.lastName}`;
}

function ruleRef(rule: Pick<HonorRule, 'key' | 'name' | 'awardedBy'>) {
  return { key: rule.key, name: rule.name, awardedBy: rule.awardedBy };
}

export function proposalId(ruleKey: string, memberId: string, year: number): string {
  return `${ruleKey}.${memberId}.${year}`;
}

@Injectable()
export class HonorsService {
  constructor(
    @Inject(HonorsRepository) private readonly repo: HonorsRepository,
    @Inject(HonorFactsRepository) private readonly facts: HonorFactsRepository,
    @Inject(HonorRulesService) private readonly rules: HonorRulesService,
    @Inject(QualificationTypesRepository) private readonly types: QualificationTypesRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(ConsentGate) private readonly consent: ConsentGate,
    @Inject(DocumentService) private readonly documents: DocumentService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async due(access: AccessContext, year: number): Promise<HonorsDueResponse> {
    this.assertAny(access, 'member.read');
    const evaluation = await this.evaluate(access, year);
    const decisions = await this.repo.decisions(year);
    const approved = new Set(decisions.filter((d) => d.decision === 'approve').map((d) => `${d.memberId}.${d.ruleKey}`));
    const items: HonorDueItem[] = [];
    for (const row of evaluation.rows) {
      const facts = honorFactsOf(row, evaluation.content);
      for (const rule of evaluation.rules.rules) {
        if (row.honors.some((h) => h.ruleKey === rule.key)) continue;
        const result = ruleReachedOn(rule, facts);
        const fromProposal = rule.kind === 'proposal' && approved.has(`${row.id}.${rule.key}`) && !isExitedOn(row, this.scope.today());
        const reached = rule.kind === 'mandatory' && result.reachedOn !== null && yearOf(result.reachedOn) === year && !isExitedOn(row, result.reachedOn);
        if (!reached && !fromProposal) continue;
        items.push({
          id: `${rule.key}.${row.id}`,
          member: { id: row.id, name: fullName(row) },
          rule: ruleRef(rule),
          basis: result.conditions.map((c) => ({ condition: c.condition, reachedOn: c.reachedOn })),
          reachedOn: result.reachedOn ?? `${year}-01-01`,
          consent: this.consentState(rule.awardedBy, rule.consentRequired, evaluation.consent.has(row.id)),
          fromProposal,
          canWrite: evaluation.writable.has(row.id),
        });
      }
    }
    return { year, items: items.sort((a, b) => a.reachedOn.localeCompare(b.reachedOn) || a.member.name.localeCompare(b.member.name, 'de')), names: await this.names(evaluation.rules) };
  }

  async proposals(access: AccessContext, year: number): Promise<HonorsProposalsResponse> {
    this.assertAny(access, 'member.read');
    const evaluation = await this.evaluate(access, year);
    const decisions = new Map((await this.repo.decisions(year)).map((d) => [`${d.memberId}.${d.ruleKey}`, d]));
    const today = this.scope.today();
    const items: HonorProposalItem[] = [];
    for (const row of evaluation.rows) {
      if (isExitedOn(row, today)) continue;
      const facts = honorFactsOf(row, evaluation.content);
      for (const rule of evaluation.rules.rules) {
        if (rule.kind !== 'proposal' || row.honors.some((h) => h.ruleKey === rule.key)) continue;
        const result = ruleReachedOn(rule, facts);
        if (!result.reachedOn || result.reachedOn > `${year}-12-31`) continue;
        const decision = decisions.get(`${row.id}.${rule.key}`);
        if (decision?.decision === 'later' || decision?.decision === 'approve') continue;
        items.push({
          id: proposalId(rule.key, row.id, year),
          member: { id: row.id, name: fullName(row) },
          rule: { ...ruleRef(rule), reason: rule.reason },
          basis: result.conditions.map((c) => ({ condition: c.condition, reachedOn: c.reachedOn })),
          reachedOn: result.reachedOn,
          state: decision?.decision === 'agm' ? 'agm' : 'open',
          reason: decision?.reason ?? null,
          canWrite: evaluation.writable.has(row.id),
        });
      }
    }
    return { year, items: items.sort((a, b) => a.member.name.localeCompare(b.member.name, 'de') || a.rule.name.localeCompare(b.rule.name, 'de')), names: await this.names(evaluation.rules) };
  }

  async decide(access: AccessContext, user: { id: string; name: string }, id: string, body: DecideProposalBody): Promise<HonorsProposalsResponse> {
    this.assertAny(access, 'member.write');
    const [ruleKey, memberId, yearText] = id.split('.');
    const year = Number(yearText);
    await this.assertMember(access, memberId);
    const current = (await this.proposals(access, year)).items.find((p) => p.id === id);
    if (!current) throw ProblemException.notFound();
    if (current.rule.reason === 'required' && !body.reason) throw ProblemException.validation([{ path: '/body/reason', code: 'too_small' }], 'Reason required');
    const before = await this.repo.decide({ memberId, ruleKey, year, decision: body.decision, reason: body.reason, userId: user.id, userName: user.name });
    this.audit.change({ field: `proposal.${ruleKey}.${year}`, oldValue: before?.decision ?? null, newValue: body.decision, memberId });
    if (body.reason) this.audit.change({ field: `proposal.${ruleKey}.${year}.reason`, oldValue: before?.reason ?? null, newValue: body.reason, memberId });
    return this.proposals(access, year);
  }

  async award(access: AccessContext, userId: string, body: AwardHonorsBody): Promise<HonorsAwardedResponse> {
    this.assertAny(access, 'member.write');
    const year = yearOf(body.awardedOn);
    const rules = await this.rules.at(`${year}-01-01`);
    const ids = body.items.map((i) => i.memberId);
    const readable = await this.repo.matchingIds(this.scope.condition(access, 'member.read', members.id), ids);
    const writable = await this.repo.matchingIds(this.scope.condition(access, 'member.write', members.id), ids);
    const errors = body.items.flatMap((item, i) => [
      ...(readable.has(item.memberId) ? [] : [{ path: `/body/items/${i}/memberId`, code: 'invalid_value' }]),
      ...(rules.rules.some((r) => r.key === item.ruleKey) ? [] : [{ path: `/body/items/${i}/ruleKey`, code: 'invalid_value' }]),
    ]);
    if (errors.length) throw ProblemException.validation(errors);
    if (body.items.some((item) => !writable.has(item.memberId))) throw ProblemException.forbidden('No member.write for every person');
    const rows = body.items.map((item) => {
      const rule = rules.rules.find((r) => r.key === item.ruleKey) as HonorRule;
      return { memberId: item.memberId, ruleKey: rule.key, name: rule.name, awardedBy: rule.awardedBy, awardedOn: body.awardedOn, occasion: body.occasion, createdBy: userId };
    });
    if ((await this.repo.award(rows)) === 'already-awarded') throw ProblemException.conflict('conflict', 'Honor already awarded');
    for (const row of rows) this.audit.change({ field: `honor.${row.ruleKey}`, oldValue: null, newValue: `${row.name} · ${row.awardedOn}`, memberId: row.memberId });
    return this.awarded(access, year);
  }

  async awarded(access: AccessContext, year: number): Promise<HonorsAwardedResponse> {
    this.assertAny(access, 'member.read');
    const rows = await this.repo.awarded(this.scope.condition(access, 'member.read', members.id), `${year}-01-01`, `${year}-12-31`);
    const rules = await this.rules.at(`${year}-01-01`);
    const consent = await this.consent.allowed([...new Set(rows.map((r) => r.honor.memberId))], 'federation-transfer');
    return {
      year,
      items: rows.map(({ honor, firstName, lastName }) => {
        const rule = rules.rules.find((r) => r.key === honor.ruleKey);
        const awardedBy = honor.awardedBy as HonorAwarder;
        return {
          id: honor.id,
          member: { id: honor.memberId, name: fullName({ firstName, lastName }) },
          name: honor.name,
          ruleKey: honor.ruleKey,
          awardedBy,
          awardedOn: honor.awardedOn,
          occasion: honor.occasion,
          consent: this.consentState(awardedBy, rule?.consentRequired ?? true, consent.has(honor.memberId)),
        };
      }),
    };
  }

  async export(access: AccessContext, query: HonorsExportQuery): Promise<StreamableFile> {
    if (!access.anyEnsemble.has('member.reports')) throw ProblemException.forbidden();
    const [due, awarded] = await Promise.all([this.due(access, query.year), this.awarded(access, query.year)]);
    const t = HONOR_EXPORT_TEXTS;
    const all = [
      ...due.items.map((i) => ({ memberId: i.member.id, cells: [i.member.name, i.rule.name, t.awarders[i.rule.awardedBy], i.reachedOn, t.states.due, t.consent[i.consent]], awardedBy: i.rule.awardedBy, consent: i.consent })),
      ...awarded.items.map((i) => ({ memberId: i.member.id, cells: [i.member.name, i.name, t.awarders[i.awardedBy], i.awardedOn, t.states.awarded, t.consent[i.consent]], awardedBy: i.awardedBy, consent: i.consent })),
    ].filter((r) => query.target === 'all' || (r.awardedBy === 'federation' && r.consent !== 'missing'));
    const reportable = await this.repo.matchingIds(this.scope.condition(access, 'member.reports', members.id), [...new Set(all.map((r) => r.memberId))]);
    const rows = all.filter((r) => reportable.has(r.memberId));
    this.audit.subjects(rows.map((r) => r.memberId));
    const title = t.title(query.year);
    if (query.format === 'xlsx') {
      const buffer = await this.documents.xlsx([{ name: title, columns: t.columns.map((header) => ({ header, width: 24 })), rows: rows.map((r) => r.cells) }]);
      return new StreamableFile(buffer, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${t.file(query.year, 'xlsx')}"` });
    }
    const pdf = await this.documents.pdf({
      title,
      subtitle: query.target === 'association' ? t.association : null,
      createdOn: this.scope.today(),
      blocks: [{ kind: 'table', columns: t.columns, rows: rows.map((r) => r.cells) }],
    });
    return new StreamableFile(Buffer.from(pdf), { type: 'application/pdf', disposition: `attachment; filename="${t.file(query.year, 'pdf')}"` });
  }

  async memberHonors(memberId: string): Promise<MemberHonorsResponse> {
    const today = this.scope.today();
    const [row] = await this.facts.load(undefined, [memberId]);
    if (!row) throw ProblemException.notFound();
    const rules = await this.rules.at(today);
    const content = await this.statute.at(today);
    const facts = honorFactsOf(row, content);
    const decisions = await this.repo.memberDecisions(memberId);
    const received = await this.repo.memberHonors(memberId);
    return {
      received: received.map((h) => ({ id: h.id, name: h.name, ruleKey: h.ruleKey, awardedBy: h.awardedBy as HonorAwarder, awardedOn: h.awardedOn, occasion: h.occasion })),
      upcoming: rules.rules
        .filter((rule) => !received.some((h) => h.ruleKey === rule.key))
        .flatMap((rule) => {
          const reachedOn = ruleReachedOn(rule, facts).reachedOn;
          return reachedOn ? [{ ruleKey: rule.key, name: rule.name, kind: rule.kind, awardedBy: rule.awardedBy, reachedOn, due: reachedOn <= today }] : [];
        })
        .sort((a, b) => a.reachedOn.localeCompare(b.reachedOn)),
      proposals: decisions.flatMap((d) => {
        const rule = rules.rules.find((r) => r.key === d.ruleKey);
        if (d.decision === 'later' || received.some((h) => h.ruleKey === d.ruleKey)) return [];
        return [{ ruleKey: d.ruleKey, name: rule?.name ?? d.ruleKey, year: d.year, state: d.decision === 'agm' ? ('agm' as const) : ('approved' as const) }];
      }),
      rules: rules.rules.map(ruleRef),
      today,
    };
  }

  async addMemberHonor(memberId: string, userId: string, body: AddMemberHonorBody): Promise<MemberHonorsResponse> {
    const rules = await this.rules.at(body.awardedOn);
    const rule = body.ruleKey ? rules.rules.find((r) => r.key === body.ruleKey) : undefined;
    if (body.ruleKey && !rule) throw ProblemException.validation([{ path: '/body/ruleKey', code: 'invalid_value' }]);
    const name = rule?.name ?? body.name ?? '';
    const result = await this.repo.award([{ memberId, ruleKey: rule?.key ?? null, name, awardedBy: rule?.awardedBy ?? body.awardedBy, awardedOn: body.awardedOn, occasion: body.occasion, createdBy: userId }]);
    if (result === 'already-awarded') throw ProblemException.conflict('conflict', 'Honor already awarded');
    this.audit.change({ field: `honor.${rule?.key ?? name}`, oldValue: null, newValue: `${name} · ${body.awardedOn}` });
    return this.memberHonors(memberId);
  }

  async removeMemberHonor(memberId: string, honorId: string): Promise<MemberHonorsResponse> {
    const removed = await this.repo.remove(memberId, honorId);
    if (!removed) throw ProblemException.notFound();
    this.audit.change({ field: `honor.${removed.ruleKey ?? removed.name}`, oldValue: `${removed.name} · ${removed.awardedOn}`, newValue: null });
    return this.memberHonors(memberId);
  }

  private async evaluate(access: AccessContext, year: number): Promise<Evaluation> {
    const rows = await this.facts.load(this.scope.condition(access, 'member.read', members.id));
    const ids = rows.map((r) => r.id);
    return {
      rows,
      rules: await this.rules.at(`${year}-01-01`),
      content: await this.statute.at(this.scope.today()),
      writable: await this.repo.matchingIds(this.scope.condition(access, 'member.write', members.id), ids),
      consent: await this.consent.allowed(ids, 'federation-transfer'),
    };
  }

  private async names(rules: HonorRulesContent): Promise<HonorNames> {
    return {
      rules: Object.fromEntries(rules.rules.map((r) => [r.key, r.name])),
      types: Object.fromEntries((await this.types.list()).map(({ type }) => [type.id, type.name])),
    };
  }

  private consentState(awardedBy: HonorAwarder, required: boolean, granted: boolean): ConsentState {
    if (awardedBy !== 'federation' || !required) return 'not-needed';
    return granted ? 'granted' : 'missing';
  }

  private async assertMember(access: AccessContext, memberId: string): Promise<void> {
    if (!(await this.repo.matchingIds(this.scope.condition(access, 'member.read', members.id), [memberId])).has(memberId)) throw ProblemException.notFound();
    if (!(await this.repo.matchingIds(this.scope.condition(access, 'member.write', members.id), [memberId])).has(memberId)) throw ProblemException.forbidden();
  }

  private assertAny(access: AccessContext, permission: 'member.read' | 'member.write'): void {
    if (!access.anyEnsemble.has(permission)) throw ProblemException.forbidden();
  }
}
