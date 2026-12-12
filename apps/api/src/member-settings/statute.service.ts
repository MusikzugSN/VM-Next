import { Inject, Injectable } from '@nestjs/common';
import type { StatuteContent } from '@vm-web/shared';
import { assembleStatute } from './rules-model';
import { RulesService } from './rules.service';
import { DEFAULT_STATUTE_CONTENT } from './statute-defaults';

@Injectable()
export class StatuteService {
  constructor(@Inject(RulesService) private readonly rules: RulesService) {}

  async at(date: string): Promise<StatuteContent> {
    return assembleStatute(await this.rules.statuteRows(), date, DEFAULT_STATUTE_CONTENT);
  }

  async currentSince(today: string): Promise<string | null> {
    const starts = (await this.rules.statuteRows()).map((r) => r.validFrom).filter((d) => d <= today);
    return starts.length ? starts.reduce((max, d) => (d > max ? d : max)) : null;
  }
}
