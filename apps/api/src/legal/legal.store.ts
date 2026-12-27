import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EMPTY_IMPRINT_DATA,
  EMPTY_PRIVACY_DATA,
  imprintDataSchema,
  joinSettingsSchema,
  legalModeSchema,
  privacyDataSchema,
  type ImprintData,
  type LegalDocument,
  type LegalDocumentSettings,
  type PrivacyData,
} from '@vm-web/shared';
import { httpUrlOrNull } from '../common/url';
import { DATABASE, type Database } from '../db/database';
import { asc, eq } from 'drizzle-orm';
import { accountingAccounts, accountingSettings, FIELD_ENTITY, fieldDefinitions, legalData, legalDocuments, members, memberSettings, type AcceptedLegalTemplate } from '../db/schema';

interface LegalDocumentRow extends LegalDocumentSettings {
  acceptedTemplate: AcceptedLegalTemplate | null;
  acceptedAt: Date | null;
  publishedHash: string | null;
  asOf: string | null;
}

export interface LegalState {
  documents: Record<LegalDocument, LegalDocumentRow>;
  imprintData: ImprintData;
  privacyData: PrivacyData;
  updatedAt: Date | null;
}

interface LegalSettingsWrite {
  documents: Record<LegalDocument, LegalDocumentSettings>;
  imprintData: ImprintData;
  privacyData: PrivacyData;
}

export interface ILegalStore {
  get(): Promise<LegalState>;
  saveSettings(write: LegalSettingsWrite): Promise<void>;
  accept(document: LegalDocument, template: AcceptedLegalTemplate, at: Date): Promise<void>;
  setPublished(document: LegalDocument, hash: string, asOf: string): Promise<void>;
  hasMembers(): Promise<boolean>;
  memberFields(): Promise<LegalMemberField[]>;
  applicationConfirmDays(): Promise<number | null>;
  accountingUse(): Promise<LegalAccountingUse | null>;
  claimMails(): Promise<boolean>;
}

export interface LegalMemberUse {
  fields: readonly LegalMemberField[];
  applicationConfirmDays: number | null;
  mailing: boolean;
}

export interface LegalAccountingUse {
  claimIbanDays: number;
}

export interface LegalMemberField {
  name: string;
  purpose: string;
}

export const LEGAL_STORE = Symbol('LEGAL_STORE');

export const LEGAL_DOCUMENTS: readonly LegalDocument[] = ['imprint', 'privacy'];

const emptyDocumentRow = (): LegalDocumentRow => ({
  mode: null,
  url: null,
  acceptedTemplate: null,
  acceptedAt: null,
  publishedHash: null,
  asOf: null,
});

@Injectable()
export class DrizzleLegalStore implements ILegalStore {
  private readonly logger = new Logger('LegalStore');

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async hasMembers(): Promise<boolean> {
    const [row] = await this.db.select({ id: members.id }).from(members).limit(1);
    return !!row;
  }

  async memberFields(): Promise<LegalMemberField[]> {
    const rows = await this.db
      .select({ name: fieldDefinitions.name, purpose: fieldDefinitions.purpose })
      .from(fieldDefinitions)
      .where(eq(fieldDefinitions.entity, FIELD_ENTITY.member))
      .orderBy(asc(fieldDefinitions.position), asc(fieldDefinitions.name));
    return rows.map((r) => ({ name: r.name, purpose: r.purpose ?? '' }));
  }

  async applicationConfirmDays(): Promise<number | null> {
    const [row] = await this.db.select({ joinSettings: memberSettings.joinSettings }).from(memberSettings).limit(1);
    const settings = joinSettingsSchema.safeParse(row?.joinSettings);
    return settings.success && settings.data.enabled ? settings.data.confirmDays : null;
  }

  async accountingUse(): Promise<LegalAccountingUse | null> {
    const [row] = await this.db.select({ claimIbanDays: accountingSettings.claimIbanDays }).from(accountingSettings).innerJoin(accountingAccounts, eq(accountingSettings.id, 1)).limit(1);
    return row ?? null;
  }

  async claimMails(): Promise<boolean> {
    const [row] = await this.db.select({ id: accountingAccounts.id }).from(accountingAccounts).innerJoin(accountingSettings, eq(accountingSettings.claimMails, true)).limit(1);
    return !!row;
  }

  async get(): Promise<LegalState> {
    const [docs, [data]] = await Promise.all([this.db.select().from(legalDocuments), this.db.select().from(legalData)]);
    const documents = { imprint: emptyDocumentRow(), privacy: emptyDocumentRow() };
    for (const row of docs) {
      if (row.document !== 'imprint' && row.document !== 'privacy') continue;
      documents[row.document] = {
        mode: legalModeSchema.nullable().catch(null).parse(row.mode),
        url: httpUrlOrNull(row.url),
        acceptedTemplate: row.acceptedTemplate ?? null,
        acceptedAt: row.acceptedAt,
        publishedHash: row.publishedHash,
        asOf: row.asOf,
      };
    }
    return {
      documents,
      imprintData: this.parse('imprint', imprintDataSchema, data?.imprintData, EMPTY_IMPRINT_DATA),
      privacyData: this.parse('privacy', privacyDataSchema, data?.privacyData, EMPTY_PRIVACY_DATA),
      updatedAt: data?.updatedAt ?? null,
    };
  }

  async saveSettings(write: LegalSettingsWrite): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      for (const document of LEGAL_DOCUMENTS) {
        const { mode, url } = write.documents[document];
        await tx
          .insert(legalDocuments)
          .values({ document, mode, url, updatedAt: now })
          .onDuplicateKeyUpdate({ set: { mode, url, updatedAt: now } });
      }
      const values = { imprintData: write.imprintData, privacyData: write.privacyData, updatedAt: now };
      await tx.insert(legalData).values({ id: 1, ...values }).onDuplicateKeyUpdate({ set: values });
    });
  }

  async accept(document: LegalDocument, template: AcceptedLegalTemplate, at: Date): Promise<void> {
    const set = { acceptedTemplate: template, acceptedAt: at, updatedAt: at };
    await this.db.insert(legalDocuments).values({ document, ...set }).onDuplicateKeyUpdate({ set });
  }

  async setPublished(document: LegalDocument, hash: string, asOf: string): Promise<void> {
    const set = { publishedHash: hash, asOf };
    await this.db.insert(legalDocuments).values({ document, ...set }).onDuplicateKeyUpdate({ set });
  }

  private parse<T>(name: string, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, value: unknown, empty: T): T {
    if (value === undefined || value === null) return empty;
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    this.logger.error(`Stored ${name} data does not match the schema – showing an empty form`);
    return empty;
  }
}

export class InMemoryLegalStore implements ILegalStore {
  state: LegalState = {
    documents: { imprint: emptyDocumentRow(), privacy: emptyDocumentRow() },
    imprintData: EMPTY_IMPRINT_DATA,
    privacyData: EMPTY_PRIVACY_DATA,
    updatedAt: null,
  };
  members = false;

  async get(): Promise<LegalState> {
    return structuredClone(this.state);
  }

  memberFieldList: LegalMemberField[] = [];
  confirmDays: number | null = null;
  accounting: LegalAccountingUse | null = null;

  async accountingUse(): Promise<LegalAccountingUse | null> {
    return this.accounting;
  }

  async applicationConfirmDays(): Promise<number | null> {
    return this.confirmDays;
  }

  claimMailsOn = false;

  async claimMails(): Promise<boolean> {
    return this.claimMailsOn;
  }

  async hasMembers(): Promise<boolean> {
    return this.members;
  }

  async memberFields(): Promise<LegalMemberField[]> {
    return structuredClone(this.memberFieldList);
  }

  async saveSettings(write: LegalSettingsWrite): Promise<void> {
    for (const d of LEGAL_DOCUMENTS) this.state.documents[d] = { ...this.state.documents[d], ...write.documents[d] };
    this.state.imprintData = structuredClone(write.imprintData);
    this.state.privacyData = structuredClone(write.privacyData);
    this.state.updatedAt = new Date();
  }

  async accept(document: LegalDocument, template: AcceptedLegalTemplate, at: Date): Promise<void> {
    this.state.documents[document] = { ...this.state.documents[document], acceptedTemplate: structuredClone(template), acceptedAt: at };
  }

  async setPublished(document: LegalDocument, hash: string, asOf: string): Promise<void> {
    this.state.documents[document] = { ...this.state.documents[document], publishedHash: hash, asOf };
  }
}
