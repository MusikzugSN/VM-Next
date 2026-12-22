import { Inject, Injectable } from '@nestjs/common';
import type { AskQuestionBody, SetAuditBalanceBody } from '@vm-web/shared';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { appendTo } from '../common/collections';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import {
  accountingAccounts as accounts,
  accountingAuditBalances as balances,
  accountingAudits as audits,
  accountingEntries as entries,
  accountingQuestionMessages as messages,
  accountingQuestions as questions,
  accountingReceipts as receipts,
  accountingYearClosings as yearClosings,
  memberships,
  rolePermissions,
  users,
} from '../db/schema';
import { lockAccounting } from './accounting-lock';
import type { Actor } from './accounting-scope';
import { onAccounts, type VisibleAccounts } from './entries.repository';

@Injectable()
export class CashAuditRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async audit(year: number) {
    const [audit] = await this.db.select().from(audits).where(eq(audits.year, year));
    return audit ?? null;
  }

  async auditors(): Promise<{ id: string; name: string; alsoBooks: boolean }[]> {
    const rows = await this.db
      .select({
        id: users.id,
        name: users.name,
        audits: sql<string>`max(${rolePermissions.permission} = 'accounting.audit')`,
        books: sql<string>`max(${users.isAdmin} or ${rolePermissions.permission} = 'accounting.book')`,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, memberships.roleId))
      .where(eq(users.status, 'active'))
      .groupBy(users.id, users.name)
      .orderBy(asc(users.name));
    return rows.filter((row) => Number(row.audits)).map((row) => ({ id: row.id, name: row.name, alsoBooks: !!Number(row.books) }));
  }

  balances(year: number) {
    return this.db
      .select({ accountId: balances.accountId, countedCents: balances.countedCents, receiptId: balances.receiptId, fileName: receipts.fileName, checkedBy: balances.checkedByName })
      .from(balances)
      .leftJoin(receipts, eq(receipts.id, balances.receiptId))
      .where(eq(balances.year, year));
  }

  async questions(year: number, visible: VisibleAccounts) {
    const rows = await this.db
      .select({
        id: questions.id,
        resolvedAt: questions.resolvedAt,
        entryId: entries.id,
        number: sql<string>`${entries.number}`,
        text: entries.text,
        amountCents: entries.amountCents,
        ensembleId: accounts.ensembleId,
      })
      .from(questions)
      .innerJoin(entries, eq(entries.id, questions.entryId))
      .innerJoin(accounts, eq(accounts.id, entries.accountId))
      .where(and(eq(questions.year, year), onAccounts(visible)))
      .orderBy(sql`${questions.resolvedAt} is not null`, asc(questions.id));
    const byQuestion = new Map<string, (typeof messages.$inferSelect)[]>();
    if (rows.length) {
      const found = await this.db.select().from(messages).where(inArray(messages.questionId, rows.map((row) => row.id))).orderBy(asc(messages.id));
      for (const message of found) appendTo(byQuestion, message.questionId, message);
    }
    return rows.map((row) => ({ ...row, messages: byQuestion.get(row.id) ?? [] }));
  }

  async openQuestions(visible: VisibleAccounts): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(questions)
      .innerJoin(entries, eq(entries.id, questions.entryId))
      .where(and(isNull(questions.resolvedAt), onAccounts(visible)));
    return row.count;
  }

  async questionEnsemble(questionId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ ensembleId: accounts.ensembleId })
      .from(questions)
      .innerJoin(entries, eq(entries.id, questions.entryId))
      .innerJoin(accounts, eq(accounts.id, entries.accountId))
      .where(eq(questions.id, questionId));
    return row?.ensembleId ?? null;
  }

  setBalance({ year, accountId, countedCents, receiptId }: SetAuditBalanceBody, actor: Actor): Promise<void> {
    return this.write(year, async (tx) => {
      const [account] = await tx.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, accountId));
      const [receipt] = receiptId ? await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.id, receiptId)) : [{ id: null }];
      if (!account || !receipt) throw ProblemException.notFound('Unknown account or receipt');
      const values = { countedCents, receiptId, checkedByName: actor.name };
      await tx.insert(balances).values({ year, accountId, ...values }).onDuplicateKeyUpdate({ set: values });
    });
  }

  ask({ year, entryNumber, text }: AskQuestionBody, actor: Actor): Promise<void> {
    return this.write(year, async (tx) => {
      const [entry] = await tx.select({ id: entries.id }).from(entries).where(and(eq(entries.number, entryNumber), sql`year(${entries.bookedOn}) = ${year}`));
      if (!entry) throw ProblemException.validation([{ path: '/body/entryNumber', code: 'unknown_entry' }]);
      const questionId = uuidv7();
      await tx.insert(questions).values({ id: questionId, year, entryId: entry.id });
      await tx.insert(messages).values({ id: uuidv7(), questionId, userId: actor.id, userName: actor.name, text });
    });
  }

  answer(questionId: string, text: string, actor: Actor): Promise<void> {
    return this.onQuestion(questionId, async (tx) => {
      await tx.insert(messages).values({ id: uuidv7(), questionId, userId: actor.id, userName: actor.name, text });
    });
  }

  resolve(questionId: string): Promise<void> {
    return this.onQuestion(questionId, async (tx) => {
      await tx.update(questions).set({ resolvedAt: new Date() }).where(eq(questions.id, questionId));
    });
  }

  finish(year: number, accountIds: readonly string[], actor: Actor): Promise<void> {
    return this.write(year, async (tx) => {
      const [closed] = await tx.select().from(yearClosings).where(eq(yearClosings.year, year));
      const [open] = await tx.select({ id: questions.id }).from(questions).where(and(eq(questions.year, year), isNull(questions.resolvedAt))).limit(1);
      const counted = await tx.select({ accountId: balances.accountId, cents: balances.countedCents }).from(balances).where(eq(balances.year, year));
      const done = new Set(counted.filter((row) => row.cents !== null).map((row) => row.accountId));
      if (!closed || open || accountIds.some((id) => !done.has(id))) throw ProblemException.conflict('audit-incomplete');
      await tx.insert(audits).values({ year, finishedByName: actor.name, finishedAt: new Date() });
    });
  }

  private async onQuestion(questionId: string, work: (tx: Tx) => Promise<void>): Promise<void> {
    const [question] = await this.db.select({ year: questions.year }).from(questions).where(eq(questions.id, questionId));
    if (!question) throw ProblemException.notFound();
    await this.write(question.year, async (tx) => {
      const [current] = await tx.select({ resolvedAt: questions.resolvedAt }).from(questions).where(eq(questions.id, questionId));
      if (current.resolvedAt) throw ProblemException.conflict('conflict', 'The question is resolved');
      await work(tx);
    });
  }

  private write<T>(year: number, work: (tx: Tx) => Promise<T>): Promise<T> {
    return retryDeadlock(() =>
      this.db.transaction(async (tx) => {
        await lockAccounting(tx);
        const [finished] = await tx.select({ year: audits.year }).from(audits).where(eq(audits.year, year));
        if (finished) throw ProblemException.conflict('audit-finished');
        return work(tx);
      }),
    );
  }
}
