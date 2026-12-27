import { Inject, Injectable } from '@nestjs/common';
import type { DonationCertificate, PartialDonationParty } from '@vm-web/shared';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database } from '../db/database';
import { retryDeadlock } from '../db/db-errors';
import {
  accountingClaims as claims,
  accountingDonationCertificates as certificates,
  accountingEntries as entries,
  accountingEntryReceipts as links,
  accountingLog,
  accountingReceipts as receipts,
  members,
} from '../db/schema';
import { lockAccounting } from './accounting-lock';
import type { Actor } from './accounting-scope';
import type { ReceiptInsert } from './receipts.repository';

export interface NewDonationCertificate {
  claimId: string;
  entryId: string;
  issuedOn: string;
  replacesId: string | null;
}

@Injectable()
export class DonationCertificatesRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async ofClaim(claimId: string): Promise<DonationCertificate[]> {
    const rows = await this.db
      .select({ id: receipts.id, fileName: receipts.fileName, mime: receipts.mime, issuedOn: certificates.issuedOn, voidedAt: certificates.voidedAt })
      .from(certificates)
      .innerJoin(receipts, eq(receipts.id, certificates.receiptId))
      .where(eq(certificates.claimId, claimId))
      .orderBy(desc(certificates.id));
    return rows.map(({ voidedAt, ...row }) => ({ ...row, valid: voidedAt === null }));
  }

  async memberOf(userId: string): Promise<PartialDonationParty | null> {
    const [row] = await this.db
      .select({ firstName: members.firstName, lastName: members.lastName, street: members.street, postalCode: members.postalCode, city: members.city })
      .from(members)
      .where(eq(members.accountUserId, userId));
    return row ? { name: `${row.firstName} ${row.lastName}`, street: row.street, postalCode: row.postalCode, city: row.city } : null;
  }

  async entryNumber(entryId: string): Promise<string | null> {
    const [row] = await this.db.select({ number: entries.number }).from(entries).where(eq(entries.id, entryId));
    return row?.number ?? null;
  }

  add({ claimId, entryId, issuedOn, replacesId }: NewDonationCertificate, file: ReceiptInsert, actor: Actor): Promise<string> {
    return retryDeadlock(() =>
      this.db.transaction(async (tx) => {
        await lockAccounting(tx);
        const [donation] = await tx
          .select({ status: entries.status })
          .from(claims)
          .innerJoin(entries, eq(entries.id, claims.entryId))
          .where(and(eq(claims.id, claimId), eq(claims.entryId, entryId), eq(claims.waived, true)));
        if (donation?.status !== 'posted') throw ProblemException.conflict('claim-not-donated');
        const valid = and(eq(certificates.entryId, entryId), isNull(certificates.voidedAt));
        const [current] = await tx.select({ receiptId: certificates.receiptId }).from(certificates).where(valid);
        if ((current?.receiptId ?? null) !== replacesId) throw ProblemException.conflict('donation-certificate-exists');
        await tx.update(certificates).set({ voidedAt: new Date() }).where(valid);
        await tx.insert(receipts).values(file);
        await tx.insert(certificates).values({ id: uuidv7(), claimId, entryId, receiptId: file.id, issuedOn });
        await tx.insert(links).values({ entryId, receiptId: file.id });
        await tx.insert(accountingLog).values({ id: uuidv7(), entryId, action: 'receipt-linked', userId: actor.id, userName: actor.name });
        return file.id;
      }),
    );
  }
}
