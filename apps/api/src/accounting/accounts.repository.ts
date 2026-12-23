import { Inject, Injectable } from '@nestjs/common';
import type { SaveAccountBody } from '@vm-web/shared';
import { asc, desc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { isUniqueViolation, retryDeadlock } from '../db/db-errors';
import { accountingAccounts as accounts, accountingEntries as entries, ensembles } from '../db/schema';
import { assertPeriodOpen, closedThrough, lockAccounting } from './accounting-lock';
import type { AccountScope } from './accounting-scope';

export interface AccountRow {
  id: string;
  name: string;
  type: 'bank' | 'cash';
  iban: string | null;
  numberPrefix: string;
  ensembleId: string;
  ensembleName: string;
  ofClub: boolean;
  openingCents: number;
  openingOn: string;
  warnNegative: boolean;
  archived: boolean;
  hasEntries: boolean;
}

export interface AccountChange {
  accountId: string;
  date: string;
  amountCents: number;
}

const usedBy = (accountId: SQL | string): SQL => sql`exists (select 1 from ${entries} e where e.account_id = ${accountId} or e.counter_account_id = ${accountId})`;

@Injectable()
export class AccountsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  closedThrough(): Promise<string | null> {
    return closedThrough(this.db);
  }

  async list(scope: AccountScope): Promise<AccountRow[]> {
    if (scope !== 'all' && !scope.length) return [];
    const rows = await this.db
      .select({
        id: accounts.id,
        name: accounts.name,
        type: accounts.type,
        iban: accounts.iban,
        numberPrefix: accounts.numberPrefix,
        ensembleId: accounts.ensembleId,
        ensembleName: ensembles.name,
        ofClub: ensembles.isRoot,
        openingCents: accounts.openingCents,
        openingOn: accounts.openingOn,
        warnNegative: accounts.warnNegative,
        archived: sql<number>`${accounts.archivedAt} is not null`,
        hasEntries: sql<number>`${usedBy(sql`${accounts.id}`)}`,
      })
      .from(accounts)
      .innerJoin(ensembles, eq(ensembles.id, accounts.ensembleId))
      .where(scope === 'all' ? undefined : inArray(accounts.ensembleId, [...scope]))
      .orderBy(sql`${ensembles.isRoot} desc`, asc(ensembles.name), asc(accounts.type), asc(accounts.name));
    return rows.map((row) => ({ ...row, archived: !!row.archived, hasEntries: !!row.hasEntries }));
  }

  async changes(accountIds: readonly string[], db: Database | Tx = this.db): Promise<AccountChange[]> {
    if (!accountIds.length) return [];
    const ids = [...accountIds];
    const own = await db
      .select({ accountId: entries.accountId, date: entries.bookedOn, amountCents: sql<string>`sum(${entries.amountCents})` })
      .from(entries)
      .where(inArray(entries.accountId, ids))
      .groupBy(entries.accountId, entries.bookedOn);
    const counter = await db
      .select({ accountId: entries.counterAccountId, date: entries.bookedOn, amountCents: sql<string>`-sum(${entries.amountCents})` })
      .from(entries)
      .where(inArray(entries.counterAccountId, ids))
      .groupBy(entries.counterAccountId, entries.bookedOn);
    return [...own, ...counter].map((row) => ({ accountId: row.accountId as string, date: row.date, amountCents: Number(row.amountCents) }));
  }

  async ensembleOf(accountId: string): Promise<string | null> {
    const [row] = await this.db.select({ ensembleId: accounts.ensembleId }).from(accounts).where(eq(accounts.id, accountId));
    return row?.ensembleId ?? null;
  }

  create(body: SaveAccountBody): Promise<string> {
    return this.write(async (tx) => {
      await assertPeriodOpen(tx, body.openingOn);
      const id = uuidv7();
      await tx.insert(accounts).values({ id, ...body });
      return id;
    });
  }

  update(accountId: string, body: SaveAccountBody): Promise<void> {
    return this.write(async (tx) => {
      const current = await this.locked(tx, accountId);
      const openingChanged = current.openingCents !== body.openingCents || current.openingOn !== body.openingOn;
      if (openingChanged) await assertPeriodOpen(tx, body.openingOn, current.openingOn);
      if ((openingChanged || current.numberPrefix !== body.numberPrefix) && (await this.isUsed(tx, accountId))) {
        throw ProblemException.conflict('account-in-use', 'Opening balance and number prefix are fixed once an entry exists');
      }
      await tx.update(accounts).set(body).where(eq(accounts.id, accountId));
    });
  }

  archive(accountId: string): Promise<void> {
    return this.write(async (tx) => {
      const account = await this.locked(tx, accountId);
      const moved = (await this.changes([accountId], tx)).reduce((sum, change) => sum + change.amountCents, 0);
      const [draft] = await tx
        .select({ id: entries.id })
        .from(entries)
        .where(sql`${entries.status} = 'draft' and (${entries.accountId} = ${accountId} or ${entries.counterAccountId} = ${accountId})`)
        .limit(1);
      if (draft || account.openingCents + moved !== 0) throw ProblemException.conflict('account-in-use', 'Account has drafts or a balance');
      await tx.update(accounts).set({ archivedAt: new Date() }).where(eq(accounts.id, accountId));
    });
  }

  restore(accountId: string): Promise<void> {
    return this.write(async (tx) => {
      await this.locked(tx, accountId);
      await tx.update(accounts).set({ archivedAt: null }).where(eq(accounts.id, accountId));
    });
  }

  activeEnsembles(): Promise<{ id: string; name: string; isRoot: boolean }[]> {
    return this.db
      .selectDistinct({ id: ensembles.id, name: ensembles.name, isRoot: ensembles.isRoot })
      .from(accounts)
      .innerJoin(ensembles, eq(ensembles.id, accounts.ensembleId))
      .where(isNull(accounts.archivedAt))
      .orderBy(desc(ensembles.isRoot), asc(ensembles.name));
  }

  async usedEnsembleIds(): Promise<string[]> {
    const rows = await this.db.selectDistinct({ id: accounts.ensembleId }).from(accounts);
    return rows.map((row) => row.id);
  }

  private async write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await retryDeadlock(() =>
        this.db.transaction(async (tx) => {
          await lockAccounting(tx);
          return work(tx);
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw ProblemException.conflict('name-taken', 'Name or number prefix is taken');
      throw error;
    }
  }

  private async locked(tx: Tx, accountId: string) {
    const [account] = await tx.select().from(accounts).where(eq(accounts.id, accountId));
    if (!account) throw ProblemException.notFound();
    return account;
  }

  private async isUsed(tx: Tx, accountId: string): Promise<boolean> {
    const [entry] = await tx
      .select({ id: entries.id })
      .from(entries)
      .where(or(eq(entries.accountId, accountId), eq(entries.counterAccountId, accountId)))
      .limit(1);
    return !!entry;
  }
}
