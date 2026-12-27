import { Inject, Injectable } from '@nestjs/common';
import { donationSettingsSchema, EMPTY_DONATION_SETTINGS, type Area, type Category, type DonationSettings, type Project, type SaveAreaBody, type SaveCategoryBody, type SaveProjectBody, type TaxSettings } from '@vm-web/shared';
import { asc, eq } from 'drizzle-orm';
import { uuidv7 } from '../common/ids/uuid-v7';
import { ProblemException } from '../common/problem-details/problem.exception';
import { DATABASE, type Database, type Tx } from '../db/database';
import { retryDeadlock, withNameTaken } from '../db/db-errors';
import { accountingAreas as areas, accountingCategories as categories, accountingProjects as projects, accountingSettings, accountingSplits as splits, ensembles } from '../db/schema';
import { lockAccounting } from './accounting-lock';

@Injectable()
export class MasterDataRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async tax(): Promise<TaxSettings> {
    const [row] = await this.db.select().from(accountingSettings).where(eq(accountingSettings.id, 1));
    return { smallBusiness: row.smallBusiness, businessLimitCents: row.businessLimitCents, businessWarnCents: row.businessWarnCents, mileageRateCents: row.mileageRateCents, claimIbanDays: row.claimIbanDays, claimMails: row.claimMails };
  }

  updateTax(tax: TaxSettings): Promise<void> {
    return this.write(async (tx) => {
      await tx.update(accountingSettings).set(tax).where(eq(accountingSettings.id, 1));
    });
  }

  async donations(): Promise<DonationSettings> {
    const [row] = await this.db.select({ settings: accountingSettings.donationSettings }).from(accountingSettings).where(eq(accountingSettings.id, 1));
    return row.settings === null ? EMPTY_DONATION_SETTINGS : donationSettingsSchema.parse(row.settings);
  }

  updateDonations(donationSettings: DonationSettings): Promise<void> {
    return this.write(async (tx) => {
      await tx.update(accountingSettings).set({ donationSettings }).where(eq(accountingSettings.id, 1));
    });
  }

  categories(): Promise<Category[]> {
    return this.db.select().from(categories).orderBy(asc(categories.direction), asc(categories.name));
  }

  areas(): Promise<Area[]> {
    return this.db.select().from(areas).orderBy(asc(areas.name));
  }

  async projects(): Promise<Project[]> {
    const rows = await this.db
      .select({ id: projects.id, name: projects.name, finished: projects.finished, ensembleId: ensembles.id, ensembleName: ensembles.name })
      .from(projects)
      .leftJoin(ensembles, eq(ensembles.id, projects.ensembleId))
      .orderBy(asc(projects.finished), asc(projects.name));
    return rows.map(({ ensembleId, ensembleName, ...row }) => ({ ...row, ensemble: ensembleId && ensembleName ? { id: ensembleId, name: ensembleName } : null }));
  }

  createCategory(body: SaveCategoryBody): Promise<void> {
    return this.write(async (tx) => {
      await tx.insert(categories).values({ id: uuidv7(), ...body });
    });
  }

  updateCategory(id: string, body: SaveCategoryBody): Promise<void> {
    return this.write(async (tx) => {
      const [current] = await tx.select().from(categories).where(eq(categories.id, id));
      if (!current) throw ProblemException.notFound();
      if (current.direction !== body.direction) {
        const [used] = await tx.select({ id: splits.id }).from(splits).where(eq(splits.categoryId, id)).limit(1);
        if (used) throw ProblemException.validation([{ path: '/body/direction', code: 'in_use' }], 'The direction of a used category is fixed');
      }
      await tx.update(categories).set(body).where(eq(categories.id, id));
    });
  }

  createArea(body: SaveAreaBody): Promise<void> {
    return this.write(async (tx) => {
      await tx.insert(areas).values({ id: uuidv7(), ...body });
    });
  }

  updateArea(id: string, body: SaveAreaBody): Promise<void> {
    return this.write(async (tx) => {
      const [result] = await tx.update(areas).set(body).where(eq(areas.id, id));
      if (!result.affectedRows) throw ProblemException.notFound();
    });
  }

  createProject(body: SaveProjectBody): Promise<void> {
    return this.write(async (tx) => {
      await this.assertEnsemble(tx, body.ensembleId);
      await tx.insert(projects).values({ id: uuidv7(), ...body });
    });
  }

  updateProject(id: string, body: SaveProjectBody): Promise<void> {
    return this.write(async (tx) => {
      await this.assertEnsemble(tx, body.ensembleId);
      const [result] = await tx.update(projects).set(body).where(eq(projects.id, id));
      if (!result.affectedRows) throw ProblemException.notFound();
    });
  }

  private write<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return withNameTaken(() =>
      retryDeadlock(() =>
        this.db.transaction(async (tx) => {
          await lockAccounting(tx);
          return work(tx);
        }),
      ),
    );
  }

  private async assertEnsemble(tx: Tx, ensembleId: string | null): Promise<void> {
    if (!ensembleId) return;
    const [ensemble] = await tx.select({ id: ensembles.id }).from(ensembles).where(eq(ensembles.id, ensembleId));
    if (!ensemble) throw ProblemException.notFound('Unknown ensemble');
  }
}
