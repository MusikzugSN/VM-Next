import { Inject, Injectable } from '@nestjs/common';
import { and, asc, inArray, type SQL } from 'drizzle-orm';
import { DATABASE, type Database } from '../db/database';
import { memberHonors, memberOffices, memberQualifications, members, memberStatusHistory } from '../db/schema';

export interface MemberFactsRow {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  statuses: { statusKey: string; validFrom: string; validTo: string | null }[];
  offices: { name: string; from: string; to: string | null }[];
  qualifications: { typeId: string; acquiredOn: string }[];
  honors: { ruleKey: string | null; awardedOn: string }[];
}

function group<T extends { memberId: string }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(row.memberId, [...(map.get(row.memberId) ?? []), row]);
  return map;
}

@Injectable()
export class HonorFactsRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async officeNames(): Promise<string[]> {
    const rows = await this.db.selectDistinct({ name: memberOffices.name }).from(memberOffices).orderBy(asc(memberOffices.name));
    return rows.map((r) => r.name);
  }

  async load(condition: SQL | undefined, memberIds?: readonly string[]): Promise<MemberFactsRow[]> {
    if (memberIds && memberIds.length === 0) return [];
    const people = await this.db
      .select({ id: members.id, firstName: members.firstName, lastName: members.lastName, birthDate: members.birthDate })
      .from(members)
      .where(and(condition, memberIds ? inArray(members.id, [...memberIds]) : undefined))
      .orderBy(asc(members.lastName), asc(members.firstName));
    if (people.length === 0) return [];
    const ids = people.map((p) => p.id);
    const statuses = group(
      await this.db
        .select({ memberId: memberStatusHistory.memberId, statusKey: memberStatusHistory.statusKey, validFrom: memberStatusHistory.validFrom, validTo: memberStatusHistory.validTo })
        .from(memberStatusHistory)
        .where(inArray(memberStatusHistory.memberId, ids))
        .orderBy(asc(memberStatusHistory.validFrom)),
    );
    const offices = group(
      await this.db.select({ memberId: memberOffices.memberId, name: memberOffices.name, from: memberOffices.validFrom, to: memberOffices.validTo }).from(memberOffices).where(inArray(memberOffices.memberId, ids)),
    );
    const qualifications = group(
      await this.db.select({ memberId: memberQualifications.memberId, typeId: memberQualifications.typeId, acquiredOn: memberQualifications.acquiredOn }).from(memberQualifications).where(inArray(memberQualifications.memberId, ids)),
    );
    const honors = group(await this.db.select({ memberId: memberHonors.memberId, ruleKey: memberHonors.ruleKey, awardedOn: memberHonors.awardedOn }).from(memberHonors).where(inArray(memberHonors.memberId, ids)));
    return people.map((p) => ({
      ...p,
      statuses: statuses.get(p.id) ?? [],
      offices: offices.get(p.id) ?? [],
      qualifications: qualifications.get(p.id) ?? [],
      honors: honors.get(p.id) ?? [],
    }));
  }
}
