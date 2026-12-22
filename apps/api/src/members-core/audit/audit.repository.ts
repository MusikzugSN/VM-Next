import { Inject, Injectable } from '@nestjs/common';
import { uuidv7 } from '../../common/ids/uuid-v7';
import { DATABASE, type Database } from '../../db/database';
import { auditEntries } from '../../db/schema';
import type { AuditKind } from './audit.decorator';

export interface AuditEntryInput {
  kind: AuditKind;
  userId: string | null;
  userName: string;
  memberId: string | null;
  block: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
}

@Injectable()
export class AuditRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async insert(entries: readonly AuditEntryInput[], db: Pick<Database, 'insert'> = this.db): Promise<void> {
    if (entries.length === 0) return;
    const at = new Date();
    await db.insert(auditEntries).values(entries.map((entry) => ({ ...entry, id: uuidv7(), at })));
  }
}
