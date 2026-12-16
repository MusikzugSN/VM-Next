import { sql } from 'drizzle-orm';
import { check, int, mysqlTable, primaryKey, unique, varchar } from 'drizzle-orm/mysql-core';
import { ensembles } from './ensembles';
import { voices } from './voices';

export const ensembleLineupVoices = mysqlTable(
  'ensemble_lineup_voices',
  {
    ensembleId: varchar('ensemble_id', { length: 36 })
      .notNull()
      .references(() => ensembles.id, { onDelete: 'cascade' }),
    voiceId: varchar('voice_id', { length: 36 })
      .notNull()
      .references(() => voices.id, { onDelete: 'restrict' }),
    position: int('position').notNull(),
    copies: int('copies').notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.ensembleId, t.voiceId] }),
    unique('ensemble_lineup_position_unique').on(t.ensembleId, t.position),
    check('ensemble_lineup_copies_check', sql`${t.copies} between 1 and 20`),
  ],
);
