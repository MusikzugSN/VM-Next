import { Inject, Injectable } from '@nestjs/common';
import { ruleNameTaken, STATUTE_RULE_KINDS, type RuleKind, type RulesResponse, type SaveRuleBody } from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { MemberScopeService } from '../members-core/member-scope.service';
import { DEFAULT_HONOR_RULES } from './honor-defaults';
import { QualificationTypesRepository } from './qualification-types.repository';
import { honorRulesValid, overlaps, planDelete, planSave, ruleItems, seedRows, statuteValid, type RulePlanError } from './rules-model';
import { RulesRepository, type RuleChangeResult, type RuleRow } from './rules.repository';
import { DEFAULT_STATUTE_CONTENT } from './statute-defaults';

export const RULES_AUDIT_BLOCK = 'statute';
const HONOR_KINDS: readonly RuleKind[] = ['honor-rule'];
const ALL_KINDS: readonly RuleKind[] = [...STATUTE_RULE_KINDS, ...HONOR_KINDS];

type ChangeError = RulePlanError | 'invalid' | 'overlap' | 'name-taken';

function kindsOf(kind: RuleKind): readonly RuleKind[] {
  return kind === 'honor-rule' ? HONOR_KINDS : STATUTE_RULE_KINDS;
}

@Injectable()
export class RulesService {
  private seeded: Promise<void> | null = null;

  constructor(
    @Inject(RulesRepository) private readonly repo: RulesRepository,
    @Inject(QualificationTypesRepository)
    private readonly types: QualificationTypesRepository,
    @Inject(HonorFactsRepository) private readonly facts: HonorFactsRepository,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async statuteRows(): Promise<RuleRow[]> {
    await this.ensureSeeded();
    return this.repo.list(STATUTE_RULE_KINDS);
  }

  async honorRows(): Promise<RuleRow[]> {
    await this.ensureSeeded();
    return this.repo.list(HONOR_KINDS);
  }

  async list(): Promise<RulesResponse> {
    await this.ensureSeeded();
    const today = this.clock.today();
    const [rows, types, offices] = await Promise.all([this.repo.list(ALL_KINDS), this.types.list(), this.facts.officeNames()]);
    return { today, items: ruleItems(rows, today), qualificationTypes: types.filter(({ type }) => !type.archivedAt).map(({ type }) => ({ id: type.id, name: type.name })), offices };
  }

  async save(body: SaveRuleBody, userId: string): Promise<RulesResponse> {
    await this.ensureSeeded();
    const result = await this.change(body.kind, (rows) => planSave(rows, body, uuidv7()), userId);
    this.record(result);
    return this.list();
  }

  async deleteVersion(versionId: string, userId: string): Promise<RulesResponse> {
    await this.ensureSeeded();
    const today = this.clock.today();
    const all = await this.repo.list(ALL_KINDS);
    const version = all.find((r) => r.id === versionId);
    if (!version) throw ProblemException.notFound();
    const result = await this.change(version.kind, (rows) => planDelete(rows, versionId, today), userId);
    this.record(result);
    return this.list();
  }

  private change(kind: RuleKind, plan: (rows: RuleRow[]) => ReturnType<typeof planSave>, userId: string): Promise<RuleChangeResult<ChangeError>> {
    const today = this.clock.today();
    const valid = (rows: RuleRow[]): ChangeError | null => {
      if (overlaps(rows)) return 'overlap';
      if (rows.some((row) => row.kind === kind && ruleNameTaken(row, rows))) return 'name-taken';
      const ok = kind === 'honor-rule' ? honorRulesValid(rows, today, DEFAULT_HONOR_RULES) : statuteValid(rows, today, DEFAULT_STATUTE_CONTENT);
      return ok ? null : 'invalid';
    };
    return this.repo.change<ChangeError>(kindsOf(kind), plan, valid, userId).then((result) => {
      if (result.status === 'changed') return result;
      throw this.problem(result.status);
    });
  }

  private record(result: RuleChangeResult<ChangeError>): void {
    if (result.status !== 'changed') return;
    const before = new Map(result.before.map((r) => [r.id, r]));
    const after = new Map(result.after.map((r) => [r.id, r]));
    for (const id of new Set([...before.keys(), ...after.keys()])) {
      const old = before.get(id);
      const now = after.get(id);
      if (old && now && JSON.stringify(old) === JSON.stringify(now)) continue;
      const row = (now ?? old) as RuleRow;
      const view = (r: RuleRow | undefined) => (r ? { validFrom: r.validFrom, validTo: r.validTo, ...(r.data as Record<string, unknown>) } : null);
      this.audit.diff(view(old), view(now), { prefix: `${row.kind}.${row.key}` });
    }
  }

  private problem(status: ChangeError): ProblemException {
    if (status === 'not-found') return ProblemException.notFound();
    if (status === 'not-planned') return ProblemException.conflict('version-not-planned');
    if (status === 'name-taken') return ProblemException.conflict('name-taken');
    if (status === 'order') return ProblemException.conflict('rule-version-order');
    if (status === 'overlap') return ProblemException.conflict('rule-overlap');
    return ProblemException.conflict('rules-invalid');
  }

  private ensureSeeded(): Promise<void> {
    this.seeded ??= this.seed().catch((error) => {
      this.seeded = null;
      throw error;
    });
    return this.seeded;
  }

  private async seed(): Promise<void> {
    const rows = seedRows(DEFAULT_STATUTE_CONTENT, DEFAULT_HONOR_RULES, uuidv7);
    await this.repo.seedIfEmpty(STATUTE_RULE_KINDS, rows.statute, null);
    await this.repo.seedIfEmpty(HONOR_KINDS, rows.honors, null);
  }
}
