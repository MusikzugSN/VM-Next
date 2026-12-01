import { Inject, Injectable } from '@nestjs/common';
import {
  ruleReachedOn,
  yearOf,
  type CreatedResponse,
  type CreateHonorRuleVersionBody,
  type HonorRule,
  type HonorRulesContent,
  type HonorRulesResponse,
  type PreviewHonorRuleResponse,
  type SaveHonorRuleBody,
} from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { honorFactsOf, isExitedOn } from '../members-core/honor-facts';
import { MemberScopeService } from '../members-core/member-scope.service';
import { VersionResolver } from '../members-core/versions';
import { DEFAULT_HONOR_RULES } from './honor-defaults';
import { HonorRulesRepository, type ChangeResult, type HonorRuleVersionRow } from './honor-rules.repository';
import { QualificationTypesRepository } from './qualification-types.repository';
import { StatuteService } from './statute.service';

export const HONOR_RULES_AUDIT_BLOCK = 'honor-rules';
const PREVIEW_YEARS = 3;

@Injectable()
export class HonorRulesService {
  constructor(
    @Inject(HonorRulesRepository) private readonly repo: HonorRulesRepository,
    @Inject(QualificationTypesRepository) private readonly types: QualificationTypesRepository,
    @Inject(HonorFactsRepository) private readonly facts: HonorFactsRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async at(date: string): Promise<HonorRulesContent> {
    return new VersionResolver(await this.repo.list()).atOrEarliest(date)?.content ?? DEFAULT_HONOR_RULES;
  }

  async details(versionId: string | undefined): Promise<HonorRulesResponse> {
    const rows = await this.repo.list();
    const resolver = new VersionResolver(rows);
    const today = this.clock.today();
    const row = versionId ? rows.find((r) => r.id === versionId) : (resolver.at(today) ?? rows[0]);
    if (versionId && !row) throw ProblemException.notFound();
    const previous = row ? resolver.before(row.validFrom) : undefined;
    const item = (r: HonorRuleVersionRow) => ({ id: r.id, validFrom: r.validFrom, note: r.note, state: resolver.stateOf(r, today) });
    const types = await this.types.list();
    return {
      version: row ? item(row) : null,
      versions: [...rows].reverse().map(item),
      rules: row?.content.rules ?? DEFAULT_HONOR_RULES.rules,
      previous: previous?.content.rules ?? null,
      qualificationTypes: types.filter(({ type }) => !type.archivedAt).map(({ type }) => ({ id: type.id, name: type.name })),
      offices: await this.officeNames(),
    };
  }

  async create(body: CreateHonorRuleVersionBody, userId: string): Promise<CreatedResponse> {
    if (body.validFrom <= this.clock.today()) throw ProblemException.validation([{ path: '/body/validFrom', code: 'too_small' }], 'validFrom must be after today');
    const id = uuidv7();
    const result = await this.repo.create({ id, validFrom: body.validFrom, note: body.note, createdBy: userId }, (existing) =>
      structuredClone(new VersionResolver(existing).atOrEarliest(body.validFrom)?.content ?? DEFAULT_HONOR_RULES),
    );
    if (result === 'date-taken') throw ProblemException.conflict('version-date-taken');
    this.audit.change({ field: 'version', oldValue: null, newValue: body.validFrom });
    return { id };
  }

  async saveRule(versionId: string, body: SaveHonorRuleBody): Promise<HonorRulesResponse> {
    if (body.previousKey !== null && body.previousKey !== body.rule.key) throw ProblemException.validation([{ path: '/body/rule/key', code: 'invalid_value' }], 'Rule keys cannot change');
    const result = await this.repo.changePlanned(versionId, this.clock.today(), (content) => {
      const index = body.previousKey === null ? -1 : content.rules.findIndex((r) => r.key === body.previousKey);
      if (body.previousKey !== null && index < 0) return 'not-found';
      return { rules: index < 0 ? [...content.rules, body.rule] : content.rules.map((r, i) => (i === index ? body.rule : r)) };
    });
    const before = this.changed(result);
    const old = before.content.rules.find((r) => r.key === body.previousKey) ?? null;
    this.audit.diff(old ? { ...old } : null, { ...body.rule }, { prefix: `${before.validFrom}.${body.rule.key}` });
    return this.details(versionId);
  }

  async removeRule(versionId: string, key: string): Promise<HonorRulesResponse> {
    const result = await this.repo.changePlanned(versionId, this.clock.today(), (content) =>
      content.rules.some((r) => r.key === key) ? { rules: content.rules.filter((r) => r.key !== key) } : 'not-found',
    );
    const before = this.changed(result);
    this.audit.change({ field: `${before.validFrom}.${key}`, oldValue: before.content.rules.find((r) => r.key === key)?.name ?? key, newValue: null });
    return this.details(versionId);
  }

  async discard(versionId: string): Promise<void> {
    const result = await this.repo.discardPlanned(versionId, this.clock.today());
    if (result.status !== 'discarded') throw result.status === 'not-found' ? ProblemException.notFound() : ProblemException.conflict('version-not-planned');
    this.audit.change({ field: 'version', oldValue: result.validFrom, newValue: null });
  }

  async preview(rule: HonorRule): Promise<PreviewHonorRuleResponse> {
    const today = this.clock.today();
    const content = await this.statute.at(today);
    const rows = (await this.facts.load(undefined)).filter((row) => !isExitedOn(row, today));
    const first = yearOf(today);
    const reached = rows.flatMap((row) => {
      if (row.honors.some((h) => h.ruleKey === rule.key)) return [];
      const date = ruleReachedOn(rule, honorFactsOf(row, content)).reachedOn;
      return date ? [yearOf(date)] : [];
    });
    return {
      years: Array.from({ length: PREVIEW_YEARS }, (_, i) => first + i).map((year) => ({
        year,
        count: reached.filter((y) => (rule.kind === 'mandatory' ? y === year : y <= year)).length,
      })),
    };
  }

  private changed(result: ChangeResult): { content: HonorRulesContent; validFrom: string } {
    if (result.status === 'changed') return { content: result.before, validFrom: result.validFrom };
    if (result.status === 'not-planned') throw ProblemException.conflict('version-not-planned');
    if (result.status === 'invalid') throw ProblemException.validation([{ path: '/body/rule', code: 'invalid_value' }], 'Rules do not validate');
    throw ProblemException.notFound();
  }

  private officeNames(): Promise<string[]> {
    return this.facts.officeNames();
  }
}
