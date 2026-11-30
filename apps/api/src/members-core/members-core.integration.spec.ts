import { eq } from 'drizzle-orm';
import type { Permission } from '@vm-web/shared';
import { AccessContext, type EnsembleNode } from '../access/access-context';
import { uuidv7 } from '../common/ids/uuid-v7';
import { consentTextVersions, consentTypes, memberConsents, memberEnsembles, members } from '../db/schema';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { ConsentGate } from './consents/consent-gate.service';
import { ConsentRepository } from './consents/consent.repository';
import { MemberAccessRepository } from './member-access.repository';
import { memberScopeOf, visibleMemberCondition } from './member-scope';

const TODAY = '2026-11-30';

describe.skipIf(!TEST_DATABASE_URL)('Mitglieder-Grundlagen (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  const ens = {} as Record<'root' | 'orchestra' | 'windClass' | 'youth', string>;
  const m = {} as Record<'orchestra' | 'windClass' | 'youth' | 'both' | 'none' | 'formerYouth' | 'futureYouth', string>;
  let tree: EnsembleNode[];

  const member = async (name: string, assignments: Array<{ ensembleId: string; validFrom: string; validTo?: string }>) => {
    const id = uuidv7();
    await testDb.db.insert(members).values({ id, memberNumber: name, firstName: name, lastName: 'Test' });
    for (const a of assignments) await testDb.db.insert(memberEnsembles).values({ id: uuidv7(), memberId: id, ...a, validTo: a.validTo ?? null });
    return id;
  };

  const access = (ensembleId: string | null, permissions: Permission[], isAdmin = false) =>
    new AccessContext({
      userId: uuidv7(),
      isAdmin,
      ensembles: tree,
      memberships: ensembleId ? [{ ensembleId, ensembleName: '', roleId: '', roleName: '', permissions }] : [],
    });

  const visible = async (ctx: AccessContext, permission: Permission = 'member.read') => {
    const rows = await testDb.db
      .select({ id: members.id })
      .from(members)
      .where(visibleMemberCondition(memberScopeOf(ctx, permission), members.id, TODAY));
    const names = Object.entries(m).filter(([, id]) => rows.some((r) => r.id === id));
    return names.map(([key]) => key).sort();
  };

  beforeAll(async () => {
    testDb = await createTestDatabase('members_core');
    const b = new LibraryBuilder(testDb.db);
    ens.root = await b.ensemble('Verein', null);
    ens.orchestra = await b.ensemble('Hauptorchester', ens.root);
    ens.windClass = await b.ensemble('Bläserklasse', ens.orchestra);
    ens.youth = await b.ensemble('Jugendorchester', ens.root);
    tree = [
      { id: ens.root, parentId: null, name: 'Verein' },
      { id: ens.orchestra, parentId: ens.root, name: 'Hauptorchester' },
      { id: ens.windClass, parentId: ens.orchestra, name: 'Bläserklasse' },
      { id: ens.youth, parentId: ens.root, name: 'Jugendorchester' },
    ];

    m.orchestra = await member('orchestra', [{ ensembleId: ens.orchestra, validFrom: '2020-01-01' }]);
    m.windClass = await member('windClass', [{ ensembleId: ens.windClass, validFrom: '2020-01-01' }]);
    m.youth = await member('youth', [{ ensembleId: ens.youth, validFrom: '2020-01-01' }]);
    m.both = await member('both', [
      { ensembleId: ens.orchestra, validFrom: '2020-01-01' },
      { ensembleId: ens.youth, validFrom: '2020-01-01' },
    ]);
    m.none = await member('none', []);
    m.formerYouth = await member('formerYouth', [{ ensembleId: ens.youth, validFrom: '2015-01-01', validTo: '2025-12-31' }]);
    m.futureYouth = await member('futureYouth', [{ ensembleId: ens.youth, validFrom: '2027-01-01' }]);
  });

  afterAll(async () => {
    await testDb?.close();
  });

  describe('visibility by ensemble (V-56)', () => {
    it('shows members of own ensembles and their descendants plus members without active ensemble', async () => {
      expect(await visible(access(ens.orchestra, ['member.read']))).toEqual(['both', 'formerYouth', 'none', 'orchestra', 'windClass']);
    });

    it('treats assignments that start later as current', async () => {
      expect(await visible(access(ens.youth, ['member.read']))).toEqual(['both', 'formerYouth', 'futureYouth', 'none', 'youth']);
    });

    it('shows everything with the right at the root or the admin flag', async () => {
      const all = ['both', 'formerYouth', 'futureYouth', 'none', 'orchestra', 'windClass', 'youth'];
      expect(await visible(access(ens.root, ['member.read']))).toEqual(all);
      expect(await visible(access(null, [], true))).toEqual(all);
    });

    it('shows nothing without the right, and derives reading from writing', async () => {
      expect(await visible(access(ens.orchestra, ['score.view']))).toEqual([]);
      expect(await visible(access(ens.windClass, ['member.write']))).toEqual(['formerYouth', 'none', 'windClass']);
    });

    it('resolves the active ensembles of a single member for the guard', async () => {
      const repo = new MemberAccessRepository(testDb.db);
      expect((await repo.activeEnsembleIds(m.both, TODAY))?.sort()).toEqual([ens.orchestra, ens.youth].sort());
      expect(await repo.activeEnsembleIds(m.formerYouth, TODAY)).toEqual([]);
      expect(await repo.activeEnsembleIds(m.none, TODAY)).toEqual([]);
      expect(await repo.activeEnsembleIds(uuidv7(), TODAY)).toBeNull();
    });
  });

  describe('ConsentGate (V-21)', () => {
    it('uses the latest decision per type; missing counts as no; archived types are ignored', async () => {
      const photo = uuidv7();
      const archived = uuidv7();
      await testDb.db.insert(consentTypes).values([
        { id: photo, name: 'Fotos', effects: ['photo-list'], position: 0 },
        { id: archived, name: 'Alte Fotos', effects: ['photo-list'], position: 1, archivedAt: new Date() },
      ]);
      const text = uuidv7();
      await testDb.db.insert(consentTextVersions).values({ id: text, consentTypeId: photo, validFrom: '2020-01-01', text: 'Fotos dürfen …' });
      const decide = (memberId: string, decision: 'granted' | 'revoked', decidedOn: string) =>
        testDb.db.insert(memberConsents).values({ id: uuidv7(), memberId, consentTypeId: photo, textVersionId: text, decision, form: 'paper', decidedOn });
      await decide(m.orchestra, 'granted', '2024-01-01');
      await decide(m.youth, 'granted', '2024-01-01');
      await decide(m.youth, 'revoked', '2025-06-01');
      await decide(m.both, 'revoked', '2023-01-01');
      await decide(m.both, 'granted', '2024-01-01');

      const gate = new ConsentGate(new ConsentRepository(testDb.db));
      const allowed = await gate.allowed(Object.values(m), 'photo-list');
      expect([...allowed].sort()).toEqual([m.orchestra, m.both].sort());
      expect(await gate.isAllowed(m.none, 'photo-list')).toBe(false);
      expect(await gate.isAllowed(m.orchestra, 'email')).toBe(false);

      await testDb.db.update(consentTypes).set({ archivedAt: new Date() }).where(eq(consentTypes.id, photo));
      expect(await gate.isAllowed(m.orchestra, 'photo-list')).toBe(false);
    });
  });
});
