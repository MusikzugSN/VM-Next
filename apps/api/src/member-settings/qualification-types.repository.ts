import { Inject, Injectable } from '@nestjs/common';
import type { SaveQualificationTypeBody } from '@vm-web/shared';
import { asc, eq, sql } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database } from '../db/database';
import { withNameTaken } from '../db/db-errors';
import { memberQualifications, qualificationTypes } from '../db/schema';
import type { QualificationTemplate } from './qualification-defaults';

export type QualificationTypeRow = typeof qualificationTypes.$inferSelect;
type TypeFields = Omit<SaveQualificationTypeBody, 'id'>;

@Injectable()
export class QualificationTypesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list() {
    return this.db
      .select({
        type: qualificationTypes,
        memberCount: sql<number>`(select count(distinct q.member_id) from ${memberQualifications} q where q.type_id = ${qualificationTypes.id})`,
      })
      .from(qualificationTypes)
      .orderBy(asc(qualificationTypes.category), asc(qualificationTypes.name));
  }

  async find(id: string): Promise<QualificationTypeRow | undefined> {
    const [row] = await this.db.select().from(qualificationTypes).where(eq(qualificationTypes.id, id));
    return row;
  }

  async create(fields: TypeFields): Promise<string> {
    const id = uuidv7();
    await withNameTaken(() => this.db.insert(qualificationTypes).values({ id, ...fields }));
    return id;
  }

  update(id: string, fields: TypeFields): Promise<QualificationTypeRow | 'not-found'> {
    return withNameTaken(() =>
      this.db.transaction(async (tx) => {
        const [before] = await tx.select().from(qualificationTypes).where(eq(qualificationTypes.id, id)).for('update');
        if (!before) return 'not-found' as const;
        await tx.update(qualificationTypes).set({ ...fields, updatedAt: new Date() }).where(eq(qualificationTypes.id, id));
        return before;
      }),
    );
  }

  async archive(id: string): Promise<QualificationTypeRow | 'not-found'> {
    return this.db.transaction(async (tx) => {
      const [before] = await tx.select().from(qualificationTypes).where(eq(qualificationTypes.id, id)).for('update');
      if (!before) return 'not-found' as const;
      await tx.update(qualificationTypes).set({ archivedAt: before.archivedAt ?? new Date(), updatedAt: new Date() }).where(eq(qualificationTypes.id, id));
      return before;
    });
  }

  addMissing(templates: readonly QualificationTemplate[]): Promise<string[]> {
    return this.db.transaction(async (tx) => {
      const existing = new Set((await tx.select({ name: qualificationTypes.name }).from(qualificationTypes).for('update')).map((r) => r.name.toLocaleLowerCase('de')));
      const missing = templates.filter((t) => !existing.has(t.name.toLocaleLowerCase('de')));
      if (missing.length) await tx.insert(qualificationTypes).values(missing.map((t) => ({ id: uuidv7(), ...t })));
      return missing.map((t) => t.name);
    });
  }
}
