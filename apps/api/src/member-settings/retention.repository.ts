import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_RETENTION, type Retention } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { memberSettings } from '../db/schema';
import { lockSettings, SETTINGS_ID } from './member-number.repository';

@Injectable()
export class RetentionRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async get(): Promise<Retention> {
    const [row] = await this.db.select().from(memberSettings).where(eq(memberSettings.id, SETTINGS_ID));
    return row ? { archiveYears: row.archiveYears, auditMonths: row.auditMonths, keepOffices: row.keepOffices, importRollbackDays: row.importRollbackDays } : { ...DEFAULT_RETENTION };
  }

  save(retention: Retention): Promise<Retention> {
    return this.db.transaction(async (tx) => {
      const before = await lockSettings(tx);
      await tx.update(memberSettings).set({ ...retention, updatedAt: new Date() }).where(eq(memberSettings.id, SETTINGS_ID));
      return { archiveYears: before.archiveYears, auditMonths: before.auditMonths, keepOffices: before.keepOffices, importRollbackDays: before.importRollbackDays };
    });
  }
}
