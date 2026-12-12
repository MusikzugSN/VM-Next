import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_JOIN_SETTINGS, joinSettingsSchema, type JoinSettings } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { memberSettings } from '../db/schema';
import { lockSettings, SETTINGS_ID } from './member-number.repository';

function parse(value: unknown): JoinSettings {
  const parsed = joinSettingsSchema.safeParse(value);
  return parsed.success ? parsed.data : structuredClone(DEFAULT_JOIN_SETTINGS);
}

@Injectable()
export class JoinSettingsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async get(): Promise<JoinSettings> {
    const [row] = await this.db.select({ joinSettings: memberSettings.joinSettings }).from(memberSettings).where(eq(memberSettings.id, SETTINGS_ID));
    return parse(row?.joinSettings);
  }

  save(settings: JoinSettings): Promise<JoinSettings> {
    return this.db.transaction(async (tx) => {
      const before = await lockSettings(tx);
      await tx.update(memberSettings).set({ joinSettings: settings, updatedAt: new Date() }).where(eq(memberSettings.id, SETTINGS_ID));
      return parse(before.joinSettings);
    });
  }
}
