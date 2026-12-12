import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { formatMemberNumber, type MemberNumberSettings } from '@vm-web/shared';
import { DATABASE, type Database, type Tx } from '../db/database';
import { memberSettings, members } from '../db/schema';

export const SETTINGS_ID = 1;

function toSettings(row: typeof memberSettings.$inferSelect): MemberNumberSettings {
  return {
    prefix: row.memberNumberPrefix,
    digits: row.memberNumberDigits,
    nextNumber: row.nextMemberNumber,
  };
}

export async function lockSettings(tx: Tx): Promise<typeof memberSettings.$inferSelect> {
  await tx
    .insert(memberSettings)
    .values({ id: SETTINGS_ID })
    .onDuplicateKeyUpdate({ set: { id: sql`id` } });
  const [row] = await tx.select().from(memberSettings).where(eq(memberSettings.id, SETTINGS_ID)).for('update');
  return row;
}

export async function allocateMemberNumber(tx: Tx): Promise<string> {
  const settings = toSettings(await lockSettings(tx));
  for (let value = settings.nextNumber; ; value++) {
    const candidate = formatMemberNumber(settings, value);
    const [taken] = await tx.select({ id: members.id }).from(members).where(eq(members.memberNumber, candidate)).limit(1);
    if (taken) continue;
    await tx
      .update(memberSettings)
      .set({ nextMemberNumber: value + 1, updatedAt: new Date() })
      .where(eq(memberSettings.id, SETTINGS_ID));
    return candidate;
  }
}

@Injectable()
export class MemberNumberRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async get(): Promise<MemberNumberSettings> {
    const [row] = await this.db.select().from(memberSettings).where(eq(memberSettings.id, SETTINGS_ID));
    return row ? toSettings(row) : { prefix: '', digits: 4, nextNumber: 1 };
  }

  save(settings: MemberNumberSettings): Promise<MemberNumberSettings> {
    return this.db.transaction(async (tx) => {
      const before = toSettings(await lockSettings(tx));
      await tx
        .update(memberSettings)
        .set({
          memberNumberPrefix: settings.prefix,
          memberNumberDigits: settings.digits,
          nextMemberNumber: settings.nextNumber,
          updatedAt: new Date(),
        })
        .where(eq(memberSettings.id, SETTINGS_ID));
      return before;
    });
  }
}
