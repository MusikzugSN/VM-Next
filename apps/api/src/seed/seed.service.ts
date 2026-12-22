import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { and, eq, like, sql } from 'drizzle-orm';
import { lineupTemplateFile, rolesFile } from './defaults';
import { SESSION_KEY_PREFIX } from '../access/session.store';
import { uuidv7 } from '../common/ids/uuid-v7';
import { DATABASE, type Database, type Tx } from '../db/database';
import { accountingCategories, cacheEntries, clubSettings, ensembles, rolePermissions, roles, seedLock, systemState } from '../db/schema';
import { DEFAULT_ACCOUNTING_CATEGORIES } from './default-accounting-categories';
import { loadDefaultRoles, type DefaultRole } from './default-roles';
import { importLineupTemplate, loadLineupTemplate } from './lineup-template';

export const INITIAL_SEED_KEY = 'seed.initial';
export const LINEUP_SEED_KEY = 'seed.lineup-template';
export const ACCOUNTING_SEED_KEY = 'seed.accounting-categories';
export const ADMIN_ROLE_NAME_KEY = 'seed.admin-role-name';
export const SESSIONS_WITHOUT_TOKENS_KEY = 'auth.sessions-without-idp-tokens';
export const FORMER_ADMIN_ROLE_NAME = 'Administrator:in';
export const ROOT_ENSEMBLE_NAME = 'Verein';

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Seed');

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.runInitialSeed(rolesFile());
    await this.runAdminRoleRename(rolesFile());
    await this.runLineupTemplateSeed(lineupTemplateFile());
    await this.runAccountingSeed();
    await this.endSessionsWithIdpTokens();
  }

  async runAccountingSeed(): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.select().from(seedLock).where(eq(seedLock.id, 1)).for('update');
      const [done] = await tx.select().from(systemState).where(eq(systemState.key, ACCOUNTING_SEED_KEY));
      if (done) return false;
      await tx.insert(accountingCategories).values(DEFAULT_ACCOUNTING_CATEGORIES.map(([name, direction, sphere]) => ({ id: uuidv7(), name, direction, sphere })));
      await tx.insert(systemState).values({ key: ACCOUNTING_SEED_KEY, value: { categories: DEFAULT_ACCOUNTING_CATEGORIES.length, at: new Date().toISOString() } });
      return true;
    });
  }

  async endSessionsWithIdpTokens(): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.select().from(seedLock).where(eq(seedLock.id, 1)).for('update');
      const [done] = await tx.select().from(systemState).where(eq(systemState.key, SESSIONS_WITHOUT_TOKENS_KEY));
      if (done) return false;
      const [ended] = await tx.delete(cacheEntries).where(like(cacheEntries.key, `${SESSION_KEY_PREFIX}%`));
      await tx.insert(systemState).values({ key: SESSIONS_WITHOUT_TOKENS_KEY, value: { ended: ended.affectedRows, at: new Date().toISOString() } });
      if (ended.affectedRows) this.logger.log(`Ended ${ended.affectedRows} sessions that may hold tokens of the identity server`);
      return true;
    });
  }

  async runLineupTemplateSeed(templateFile: string): Promise<boolean> {
    const template = await loadLineupTemplate(templateFile);
    return this.db.transaction(async (tx) => {
      await tx.select().from(seedLock).where(eq(seedLock.id, 1)).for('update');
      const [done] = await tx.select().from(systemState).where(eq(systemState.key, LINEUP_SEED_KEY));
      if (done) return false;
      const result = await importLineupTemplate(tx, template);
      await tx.insert(systemState).values({
        key: LINEUP_SEED_KEY,
        value: { version: template.version, name: template.name, at: new Date().toISOString() },
      });
      this.logger.log(
        `Lineup template "${template.name}": ${result.createdInstruments} instruments, ${result.createdVoices} voices created`,
      );
      return true;
    });
  }

  async runAdminRoleRename(rolesFile: string): Promise<boolean> {
    const name = (await loadDefaultRoles(rolesFile)).roles.find((role) => role.key === 'admin')?.name;
    if (!name || name === FORMER_ADMIN_ROLE_NAME) return false;
    return this.db.transaction(async (tx) => {
      await tx.select().from(seedLock).where(eq(seedLock.id, 1)).for('update');
      const [done] = await tx.select().from(systemState).where(eq(systemState.key, ADMIN_ROLE_NAME_KEY));
      if (done) return false;
      const [taken] = await tx.select({ id: roles.id }).from(roles).where(sql`lower(${roles.name}) = lower(${name})`).for('update');
      const unchanged = and(eq(roles.defaultKey, 'admin'), eq(roles.name, FORMER_ADMIN_ROLE_NAME));
      const renamed = !taken && (await tx.update(roles).set({ name, updatedAt: new Date() }).where(unchanged))[0].affectedRows > 0;
      await tx.insert(systemState).values({ key: ADMIN_ROLE_NAME_KEY, value: { renamed, at: new Date().toISOString() } });
      if (renamed) this.logger.log(`Renamed the default role "${FORMER_ADMIN_ROLE_NAME}" to "${name}"`);
      return renamed;
    });
  }

  async runInitialSeed(rolesFile: string): Promise<boolean> {
    const defaults = await loadDefaultRoles(rolesFile);
    return this.db.transaction(async (tx) => {
      await tx.select().from(seedLock).where(eq(seedLock.id, 1)).for('update');
      const [done] = await tx.select().from(systemState).where(eq(systemState.key, INITIAL_SEED_KEY));
      if (done) return false;

      const now = new Date();
      const roleIds = new Map<string, string>();
      for (const role of defaults.roles) roleIds.set(role.key, await insertRole(tx, role, now));

      const rootId = uuidv7();
      await tx.insert(ensembles).values({ id: rootId, name: ROOT_ENSEMBLE_NAME, isRoot: true, createdAt: now, updatedAt: now });

      await tx.insert(clubSettings).values({
        id: 1,
        clubName: ROOT_ENSEMBLE_NAME,
        defaultEnsembleId: rootId,
        defaultRoleId: roleIds.get('admin'),
        updatedAt: now,
      });

      await tx.insert(systemState).values({
        key: INITIAL_SEED_KEY,
        value: { rolesVersion: defaults.version, at: now.toISOString() },
        updatedAt: now,
      });
      this.logger.log(`First start: imported ${defaults.roles.length} default roles, created root ensemble`);
      return true;
    });
  }
}

async function insertRole(tx: Tx, role: DefaultRole, now: Date): Promise<string> {
  const id = uuidv7();
  await tx.insert(roles).values({ id, defaultKey: role.key, name: role.name, createdAt: now, updatedAt: now });
  if (role.permissions.length) {
    await tx.insert(rolePermissions).values(role.permissions.map((permission) => ({ roleId: id, permission })));
  }
  return id;
}
