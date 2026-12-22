import { int, mysqlTable } from 'drizzle-orm/mysql-core';

export const scoreImportLock = mysqlTable('score_import_lock', {
  id: int('id').primaryKey(),
});
