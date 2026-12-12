import { Inject, Injectable } from '@nestjs/common';
import { ruleReachedOn, yearOf, type HonorRule, type HonorRulesContent, type PreviewHonorRuleResponse } from '@vm-web/shared';
import { HonorFactsRepository } from '../members-core/honor-facts.repository';
import { honorFactsOf, isExitedOn } from '../members-core/honor-facts';
import { MemberScopeService } from '../members-core/member-scope.service';
import { DEFAULT_HONOR_RULES } from './honor-defaults';
import { assembleHonorRules } from './rules-model';
import { RulesService } from './rules.service';
import { StatuteService } from './statute.service';

const PREVIEW_YEARS = 3;

@Injectable()
export class HonorRulesService {
  constructor(
    @Inject(RulesService) private readonly rules: RulesService,
    @Inject(HonorFactsRepository) private readonly facts: HonorFactsRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberScopeService) private readonly clock: MemberScopeService,
  ) {}

  async at(date: string): Promise<HonorRulesContent> {
    return assembleHonorRules(await this.rules.honorRows(), date, DEFAULT_HONOR_RULES);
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
}
