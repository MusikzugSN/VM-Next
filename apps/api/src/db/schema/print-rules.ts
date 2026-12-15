import { sql } from 'drizzle-orm';
import { check, int, mysqlTable, primaryKey, text, varchar } from 'drizzle-orm/mysql-core';

import { ensembles } from './ensembles';

export const ensemblePrintRules = mysqlTable(
  'ensemble_print_rules',
  {
    ensembleId: varchar('ensemble_id', { length: 36 })
      .notNull()
      .references(() => ensembles.id, { onDelete: 'cascade' }),
    fromPages: int('from_pages').notNull(),
    mode: text('mode', { enum: ['simplex', 'duplex'] }).notNull(),
    paper: varchar('paper', { length: 2, enum: ['a4', 'a3'] })
      .notNull()
      .default('a4'),
  },
  (t) => [
    primaryKey({ columns: [t.ensembleId, t.fromPages] }),
    check('ensemble_print_rules_from_check', sql`${t.fromPages} >= 1`),
    check('ensemble_print_rules_mode_check', sql`${t.mode} in ('simplex', 'duplex')`),
    check('ensemble_print_rules_paper_check', sql`${t.paper} in ('a4', 'a3')`),
  ],
);
