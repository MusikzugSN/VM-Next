import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_YEAR_END_CHECK_FROM, type CheckSettings } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { memberSettings } from '../db/schema';
import { lockSettings, SETTINGS_ID } from './member-number.repository';

@Injectable()
export class CheckSettingsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async get(): Promise<CheckSettings> {
    const [row] = await this.db.select({ yearEndCheckFrom: memberSettings.yearEndCheckFrom }).from(memberSettings).where(eq(memberSettings.id, SETTINGS_ID));
    return { yearEndCheckFrom: row?.yearEndCheckFrom ?? DEFAULT_YEAR_END_CHECK_FROM };
  }

  save(settings: CheckSettings): Promise<CheckSettings> {
    return this.db.transaction(async (tx) => {
      const before = await lockSettings(tx);
      await tx.update(memberSettings).set({ yearEndCheckFrom: settings.yearEndCheckFrom, updatedAt: new Date() }).where(eq(memberSettings.id, SETTINGS_ID));
      return { yearEndCheckFrom: before.yearEndCheckFrom };
    });
  }
}
