import { eq } from 'drizzle-orm';
import { API_ROUTES } from '@vm-web/shared';
import { uuidv7 } from '../common/ids/uuid-v7';
import { FIELD_ENTITY, fieldDefinitions, fieldOptions, folderEntries, folders, scoreFieldValues, scoreImportLock, scores } from '../db/schema';
import { MeRepository } from '../me/me.repository';
import { expandPermissions } from '../seed/default-roles';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
import { LibraryBuilder } from '../testing/library-builder';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { FieldsRepository } from './fields.repository';
import { FieldsService } from './fields.service';
import { ScoreImportRepository } from './score-import.repository';
import { ScoreImportService } from './score-import.service';
import { ScoresController } from './scores.controller';
import { FoldersRepository } from '../folders/folders.repository';
import { ScoresRepository } from './scores.repository';
import { ScoresService } from './scores.service';

describe.skipIf(!TEST_DATABASE_URL)('CSV-Import (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  const ids = {} as Record<string, string>;

  beforeAll(async () => {
    testDb = await createTestDatabase('scoreimport');
    const b = new LibraryBuilder(testDb.db);
    ids.root = await b.ensemble('Verein', null);
    ids.orchestra = await b.ensemble('Hauptorchester', ids.root);
    ids.youth = await b.ensemble('Jugendorchester', ids.root);
    await b.settings(ids.orchestra);

    const librarian = await b.role('Notenwart:in', expandPermissions(['score.*', 'folder.*']));
    const scoresOnly = await b.role('Stücke', expandPermissions(['score.*']));
    const viewer = await b.role('Lesend', ['score.view', 'score.create']);
    for (const [name, role] of [
      ['lib', librarian],
      ['scores', scoresOnly],
      ['viewer', viewer],
    ] as const) {
      ids[name] = await b.user(name);
      await b.member(ids[name], ids.orchestra, role);
    }

    ids.schoenfeld = await b.score('Schönfeld-Marsch', null);
    ids.konzertmappe = await b.folder(ids.orchestra, 'Konzertmappe');
    ids.taken = await b.score('Platzhalter', null);
    await b.inFolder(ids.konzertmappe, [[ids.taken, '7']]);
    await testDb.db.update(scores).set({ publisher: 'Rundel' }).where(eq(scores.id, ids.schoenfeld));

    t = await createTestApp(
      {
        controllers: [ScoresController],
        providers: [ScoresRepository, FieldsRepository, ScoreImportRepository, FoldersRepository, ScoresService, FieldsService, ScoreImportService, MeRepository, ClubSettingsRepository],
      },
      { database: testDb.db, providers: [{ provide: FILE_STORAGE, useValue: {} }] },
    );
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const post = async (who: string, body: unknown): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = await t.loginAs({ userId: ids[who] });
    headers['content-type'] = 'application/json';
    const res = await fetch(`${t.baseUrl}/scores/scores/import`, { method: 'POST', headers, body: JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  };

  const rows = [
    { line: 2, fixed: { title: 'Schönfeld-Marsch', composer: 'Carl Michael Ziehrer', publisher: 'Halter' }, custom: { 'new:genre': 'Marsch' }, folder: { name: 'Grünes Marschbuch', number: '1' } },
    { line: 3, fixed: { title: ' Waldzauber ', composer: 'Peter Fihn', duration: '3:30' }, custom: { 'new:genre': 'Walzer' }, folder: { name: 'konzertmappe', number: '3' } },
    { line: 4, fixed: { title: 'waldzauber', composer: 'Peter Fihn' }, custom: {}, folder: { name: 'Grünes Marschbuch', number: '2' } },
    { line: 5, fixed: { title: '' }, custom: {}, folder: null },
    { line: 6, fixed: { title: 'Neu mit belegter Nummer' }, custom: {}, folder: { name: 'Konzertmappe', number: '7' } },
    { line: 7, fixed: { title: 'Falsche Dauer', duration: 'lang' }, custom: {}, folder: null },
  ];
  const body = (dryRun: boolean, extra: object = {}) => ({
    dryRun,
    newFields: [{ key: 'genre', name: 'Genre', type: 'select' }],
    folderEnsembleId: ids.orchestra,
    rows,
    ...extra,
  });

  it('needs score.create and score.edit, and folder.edit for folder entries', async () => {
    expect((await post('viewer', body(true))).status).toBe(403);
    expect((await post('scores', body(true))).status).toBe(404);
    expect((await post('lib', body(true, { folderEnsembleId: ids.youth }))).status).toBe(404);
    expect((await post('lib', body(true, { folderEnsembleId: null }))).status).toBe(400);
    expect((await post('scores', { dryRun: true, rows: [{ line: 2, fixed: { title: 'Ohne Mappe' } }] })).status).toBe(200);
  });

  it('accepts large imports (over the 100 kB JSON limit of other routes)', async () => {
    const composer = 'K'.repeat(150);
    const big = Array.from({ length: 1000 }, (_, i) => ({ line: i + 2, fixed: { title: `Stück ${i}`, composer } }));
    const res = await post('lib', { dryRun: true, rows: big });
    expect(res.status).toBe(200);
    expect(res.body.summary.create).toBe(1000);

    const headers: Record<string, string> = await t.loginAs({ userId: ids.lib });
    headers['content-type'] = 'application/json';
    const tooBig = await fetch(`${t.baseUrl}/scores/scores/create`, { method: 'POST', headers, body: JSON.stringify({ title: 'x', padding: 'x'.repeat(200_000) }) });
    expect(tooBig.status).toBe(413);
  });

  it('previews matches, merges rows of the same file and writes nothing on a dry run', async () => {
    const res = await post('lib', body(true));
    expect(res.status).toBe(200);
    const byLine = Object.fromEntries(res.body.rows.map((r: { line: number }) => [r.line, r]));
    expect(byLine[2]).toMatchObject({ action: 'link', failed: false, match: { id: ids.schoenfeld, inFile: false }, folder: { name: 'Grünes Marschbuch', isNew: true } });
    expect(byLine[3]).toMatchObject({ action: 'create', title: 'Waldzauber', match: null, folder: { name: 'Konzertmappe', isNew: false } });
    expect(byLine[4]).toMatchObject({ action: 'link', match: { inFile: true } });
    expect(byLine[5]).toMatchObject({ failed: true, issues: [{ target: 'title', code: 'required', level: 'error' }] });
    expect(byLine[6]).toMatchObject({ action: 'create', failed: false, issues: [{ target: 'folder', code: 'folder-number-taken', level: 'warning' }] });
    expect(byLine[7]).toMatchObject({ failed: true, issues: [{ target: 'duration', code: 'invalid_duration' }] });
    expect(res.body.summary).toEqual({ create: 2, link: 2, overwrite: 0, skip: 0, failed: 2, newFolders: ['Grünes Marschbuch'], newOptions: 2 });
    expect(res.body.rows.every((r: { scoreId: unknown }) => r.scoreId === null)).toBe(true);

    expect(await testDb.db.select().from(fieldDefinitions)).toEqual([]);
    expect((await testDb.db.select().from(scores)).length).toBe(2);
  });

  it('imports: creates scores, fields, options and folders; link fills only empty fields', async () => {
    const res = await post('lib', body(false));
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({ create: 2, link: 2, failed: 2 });

    const [genre] = await testDb.db.select().from(fieldDefinitions);
    expect(genre).toMatchObject({ name: 'Genre', type: 'select' });
    const options = await testDb.db.select().from(fieldOptions).where(eq(fieldOptions.fieldId, genre.id));
    expect(options.map((o) => o.label).sort()).toEqual(['Marsch', 'Walzer']);
    const marsch = options.find((o) => o.label === 'Marsch')?.id;

    const [schoenfeld] = await testDb.db.select().from(scores).where(eq(scores.id, ids.schoenfeld));
    const schoenfeldValues = await testDb.db.select({ fieldId: scoreFieldValues.fieldId, value: scoreFieldValues.value }).from(scoreFieldValues).where(eq(scoreFieldValues.scoreId, ids.schoenfeld));
    const customValues = Object.fromEntries(schoenfeldValues.map((v) => [v.fieldId, v.value]));
    expect({ ...schoenfeld, customValues }).toMatchObject({ composer: 'Carl Michael Ziehrer', publisher: 'Rundel', customValues: { [genre.id]: marsch } });

    const waldzauber = res.body.rows.find((r: { line: number }) => r.line === 3).scoreId;
    expect(res.body.rows.find((r: { line: number }) => r.line === 4).scoreId).toBe(waldzauber);
    const [w] = await testDb.db.select().from(scores).where(eq(scores.id, waldzauber));
    expect(w).toMatchObject({ title: 'Waldzauber', composer: 'Peter Fihn', durationSeconds: 210 });

    const [gruen] = await testDb.db.select().from(folders).where(eq(folders.name, 'Grünes Marschbuch'));
    expect(gruen.ensembleId).toBe(ids.orchestra);
    const entries = await testDb.db.select().from(folderEntries);
    const of = (folderId: string) => entries.filter((e) => e.folderId === folderId).map((e) => [e.scoreId, e.number]);
    expect(of(gruen.id)).toEqual(expect.arrayContaining([[ids.schoenfeld, '1'], [waldzauber, '2']]));
    expect(of(ids.konzertmappe)).toEqual(expect.arrayContaining([[ids.taken, '7'], [waldzauber, '3']]));
    expect(of(ids.konzertmappe)).toHaveLength(2);
  });

  it('a second import matches the existing scores; overwrite replaces values, existing options are reused', async () => {
    const res = await post('lib', {
      dryRun: false,
      folderEnsembleId: ids.orchestra,
      rows: [{ line: 2, fixed: { title: 'Schönfeld-Marsch', publisher: 'Halter' }, action: 'overwrite', folder: { name: 'Grünes Marschbuch', number: '9' } }],
    });
    expect(res.status).toBe(200);
    expect(res.body.rows[0]).toMatchObject({ action: 'overwrite', issues: [{ code: 'folder-other-number', level: 'warning' }] });
    const [schoenfeld] = await testDb.db.select().from(scores).where(eq(scores.id, ids.schoenfeld));
    expect(schoenfeld.publisher).toBe('Halter');

    expect((await post('lib', body(true, { newFields: [{ key: 'genre', name: 'genre', type: 'text' }] }))).status).toBe(409);
  });

  it('number suffix: 1, 1a and 1b in the same folder; duplicate and too long suffixes are warnings', async () => {
    const res = await post('lib', {
      dryRun: false,
      folderEnsembleId: ids.orchestra,
      rows: [
        { line: 2, fixed: { title: 'Teil B' }, folder: { name: 'Zusatzmappe', number: '1', numberSuffix: 'b' } },
        { line: 3, fixed: { title: 'Ohne Zusatz' }, folder: { name: 'Zusatzmappe', number: '1' } },
        { line: 4, fixed: { title: 'Teil A' }, folder: { name: 'Zusatzmappe', number: '1', numberSuffix: ' a ' } },
        { line: 5, fixed: { title: 'Doppelt' }, folder: { name: 'Zusatzmappe', number: '1', numberSuffix: 'a' } },
        { line: 6, fixed: { title: 'Zu lang' }, folder: { name: 'Zusatzmappe', number: '2', numberSuffix: 'ab' } },
        { line: 7, fixed: { title: 'Leerer Zusatz' }, folder: { name: 'Zusatzmappe', number: '2', numberSuffix: '' } },
      ],
    });
    expect(res.status).toBe(200);
    const byLine = Object.fromEntries(res.body.rows.map((r: { line: number }) => [r.line, r]));
    expect(byLine[2]).toMatchObject({ folder: { number: '1b' }, issues: [] });
    expect(byLine[4]).toMatchObject({ folder: { number: '1a' }, issues: [] });
    expect(byLine[5].issues).toEqual([{ target: 'folder', code: 'folder-number-taken', level: 'warning' }]);
    expect(byLine[6].issues).toEqual([{ target: 'folder', code: 'folder-number-suffix-invalid', level: 'warning' }]);

    const [folder] = await testDb.db.select().from(folders).where(eq(folders.name, 'Zusatzmappe'));
    const entries = await testDb.db
      .select({ number: folderEntries.number, suffix: folderEntries.numberSuffix })
      .from(folderEntries)
      .where(eq(folderEntries.folderId, folder.id))
      .orderBy(folderEntries.numberSortKey);
    expect(entries).toEqual([
      { number: '1', suffix: null },
      { number: '1', suffix: 'a' },
      { number: '1', suffix: 'b' },
      { number: '2', suffix: null },
    ]);

    const scoreId = byLine[5].scoreId;
    await expect(testDb.db.insert(folderEntries).values({ folderId: folder.id, scoreId, number: '1', numberSuffix: 'a', numberSortKey: 'x' })).rejects.toThrow();
    await expect(testDb.db.insert(folderEntries).values({ folderId: folder.id, scoreId, number: '2', numberSortKey: 'x' })).rejects.toThrow();
  });

  it('runs parallel imports of the same file one after the other', async () => {
    const parallel = {
      dryRun: false,
      folderEnsembleId: ids.orchestra,
      rows: Array.from({ length: 30 }, (_, i) => ({ line: i + 2, fixed: { title: `Parallel ${i}`, composer: 'Zwei Fenster' }, custom: {}, folder: { name: 'Parallelmappe', number: `${i + 1}` } })),
    };
    const results = await Promise.all([post('lib', parallel), post('lib', parallel)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(results.map((r) => r.body.summary.create).sort((a, b) => a - b)).toEqual([0, 30]);
    expect(results.map((r) => r.body.summary.link).sort((a, b) => a - b)).toEqual([0, 30]);
    expect(await testDb.db.select({ id: scores.id }).from(scores).where(eq(scores.composer, 'Zwei Fenster'))).toHaveLength(30);
    expect(await testDb.db.select({ id: folders.id }).from(folders).where(eq(folders.name, 'Parallelmappe'))).toHaveLength(1);
  });

  it('answers a preview while another import holds the lock, and lets a second import wait', async () => {
    const preview = { dryRun: true, rows: [{ line: 2, fixed: { title: 'Nur Vorschau' } }] };
    let importDone = false;
    let waiting: Promise<unknown> = Promise.resolve();
    await testDb.db.transaction(async (tx) => {
      await tx.select().from(scoreImportLock).for('update');
      waiting = post('lib', { ...preview, dryRun: false }).then((r) => {
        importDone = true;
        expect(r.status).toBe(200);
      });
      expect((await post('lib', preview)).status).toBe(200);
      expect(importDone).toBe(false);
    });
    await waiting;
    expect(importDone).toBe(true);
  });

  it('keeps what someone else saves in a score while the import runs', async () => {
    const [id, fieldA, fieldB] = [uuidv7(), uuidv7(), uuidv7()];
    await testDb.db.insert(scores).values({ id, title: 'Nebenläufig', composer: 'Alt', publisher: 'Alt' });
    await testDb.db.insert(fieldDefinitions).values([
      { id: fieldA, entity: FIELD_ENTITY.score, name: 'Ablage', type: 'text', required: false, position: 93 },
      { id: fieldB, entity: FIELD_ENTITY.score, name: 'Regal', type: 'text', required: false, position: 94 },
    ]);
    await testDb.db.insert(scoreFieldValues).values([{ scoreId: id, fieldId: fieldA, value: 'alt' }, { scoreId: id, fieldId: fieldB, value: 'alt' }]);
    let importing: ReturnType<typeof post> | undefined;
    await testDb.db.transaction(async (tx) => {
      await tx.update(scores).set({ publisher: 'Hand' }).where(eq(scores.id, id));
      await tx.update(scoreFieldValues).set({ value: 'Hand' }).where(eq(scoreFieldValues.fieldId, fieldB));
      importing = post('lib', { dryRun: false, rows: [{ line: 2, action: 'overwrite', fixed: { title: 'Nebenläufig', arranger: 'Import' }, custom: { [fieldA]: 'Import' } }] });
      void importing.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect((await importing)?.status).toBe(200);
    const [score] = await testDb.db.select().from(scores).where(eq(scores.id, id));
    expect(score).toMatchObject({ composer: 'Alt', arranger: 'Import', publisher: 'Hand' });
    const values = await testDb.db.select().from(scoreFieldValues).where(eq(scoreFieldValues.scoreId, id));
    expect(Object.fromEntries(values.map((v) => [v.fieldId, v.value]))).toEqual({ [fieldA]: 'Import', [fieldB]: 'Hand' });
  });

  it('lets several people create scores with custom fields while an import runs', async () => {
    const fieldId = uuidv7();
    await testDb.db.insert(fieldDefinitions).values({ id: fieldId, entity: FIELD_ENTITY.score, name: 'Signatur', type: 'text', required: false, position: 95 });
    const repo = t.app.get(ScoresRepository);
    const fixed = (title: string) => ({ title, composer: null, arranger: null, publisher: null, publisherNumber: null, durationSeconds: null });
    const importing = post('lib', { dryRun: false, rows: Array.from({ length: 1000 }, (_, i) => ({ line: i + 2, fixed: { title: `Import ${i}` }, custom: { [fieldId]: `I${i}` } })) });
    const created = Array.from({ length: 60 }, (_, i) => new Promise((resolve) => setTimeout(resolve, i * 10)).then(() => repo.insertScore(uuidv7(), fixed(`Hand ${i}`), { [fieldId]: `H${i}` }, [], [])));
    expect((await Promise.all(created)).every((result) => result.kind === 'created')).toBe(true);
    expect((await importing).status).toBe(200);
    expect(await testDb.db.select().from(scoreFieldValues).where(eq(scoreFieldValues.fieldId, fieldId))).toHaveLength(1060);
  });

  it('plans again when a score is deleted or put into the folder while the import runs', async () => {
    const [gone, moved, folderId] = [uuidv7(), uuidv7(), uuidv7()];
    await testDb.db.insert(scores).values([{ id: gone, title: 'Verschwindet' }, { id: moved, title: 'Wandert' }]);
    await testDb.db.insert(folders).values({ id: folderId, ensembleId: ids.orchestra, name: 'Wechselmappe' });
    let importing: ReturnType<typeof post> | undefined;
    await testDb.db.transaction(async (tx) => {
      await tx.delete(scores).where(eq(scores.id, gone));
      await tx.insert(folderEntries).values({ folderId, scoreId: moved, number: '7', numberSortKey: 'x' });
      importing = post('lib', {
        dryRun: false,
        folderEnsembleId: ids.orchestra,
        rows: [
          { line: 2, action: 'overwrite', fixed: { title: 'Verschwindet', composer: 'Neu' } },
          { line: 3, fixed: { title: 'Wandert' }, folder: { name: 'Wechselmappe', number: '8' } },
        ],
      });
      void importing.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    const result = await importing;
    expect(result?.status).toBe(200);
    expect(result?.body.rows.map((r: { action: string }) => r.action)).toEqual(['create', 'link']);
    expect(await testDb.db.select({ composer: scores.composer }).from(scores).where(eq(scores.title, 'Verschwindet'))).toEqual([{ composer: 'Neu' }]);
    expect(await testDb.db.select({ number: folderEntries.number }).from(folderEntries).where(eq(folderEntries.folderId, folderId))).toEqual([{ number: '7' }]);
  });

  it('uses a folder that somebody creates while the import runs', async () => {
    const folderId = uuidv7();
    let importing: ReturnType<typeof post> | undefined;
    await testDb.db.transaction(async (tx) => {
      await tx.insert(folders).values({ id: folderId, ensembleId: ids.orchestra, name: 'Zwischendurchmappe' });
      importing = post('lib', { dryRun: false, folderEnsembleId: ids.orchestra, rows: [{ line: 2, fixed: { title: 'Parallelstück' }, folder: { name: 'Zwischendurchmappe', number: '1' } }] });
      void importing.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect((await importing)?.status).toBe(200);
    expect(await testDb.db.select({ number: folderEntries.number }).from(folderEntries).where(eq(folderEntries.folderId, folderId))).toEqual([{ number: '1' }]);
    expect(await testDb.db.select().from(scores).where(eq(scores.title, 'Parallelstück'))).toHaveLength(1);
  });

  it('keeps both of two parallel changes of one field consistent', async () => {
    const headers: Record<string, string> = { ...(await t.loginAs({ userId: ids.lib })), 'content-type': 'application/json' };
    const id = uuidv7();
    const [first, second] = [uuidv7(), uuidv7()];
    await testDb.db.insert(fieldDefinitions).values({ id, entity: FIELD_ENTITY.score, name: 'Schwierigkeit', type: 'select', required: false, position: 90 });
    await testDb.db.insert(fieldOptions).values([{ id: first, fieldId: id, label: 'leicht', position: 0 }, { id: second, fieldId: id, label: 'schwer', position: 1 }]);
    const update = (options: { id: string; label: string }[]) =>
      fetch(t.baseUrl + API_ROUTES.scores.updateField.path.replace(':fieldId', id).replace(/^/, `/${API_ROUTES.scores.base}/`), { method: 'POST', headers, body: JSON.stringify({ name: 'Schwierigkeit', required: false, options }) });
    const statuses = (await Promise.all([update([{ id: first, label: 'leicht' }]), update([{ id: second, label: 'schwer' }])])).map((r) => r.status).sort();
    expect(statuses).toEqual([204, 400]);
    expect(await testDb.db.select().from(fieldOptions).where(eq(fieldOptions.fieldId, id))).toHaveLength(1);
  });

  it('checks a changed field before its name and lets the change wait for a running import', async () => {
    const headers: Record<string, string> = { ...(await t.loginAs({ userId: ids.lib })), 'content-type': 'application/json' };
    const [id, option] = [uuidv7(), uuidv7()];
    await testDb.db.insert(fieldDefinitions).values([
      { id, entity: FIELD_ENTITY.score, name: 'Besetzung', type: 'select', required: false, position: 91 },
      { id: uuidv7(), entity: FIELD_ENTITY.score, name: 'Belegt', type: 'text', required: false, position: 92 },
    ]);
    await testDb.db.insert(fieldOptions).values({ id: option, fieldId: id, label: 'klein', position: 0 });
    const update = async (fieldId: string, name: string, options: { id: string; label: string }[]) => {
      const res = await fetch(`${t.baseUrl}/${API_ROUTES.scores.base}/${API_ROUTES.scores.updateField.path.replace(':fieldId', fieldId)}`, { method: 'POST', headers, body: JSON.stringify({ name, required: false, options }) });
      return res.status === 204 ? 'ok' : ((await res.json()) as { code: string }).code;
    };
    const known = [{ id: option, label: 'klein' }];
    expect(await update(uuidv7(), 'Belegt', known)).toBe('not-found');
    expect(await update(id, 'Belegt', [{ id: uuidv7(), label: 'klein' }])).toBe('validation-failed');
    expect(await update(id, 'Belegt', known)).toBe('name-taken');

    let changed = false;
    let waiting: Promise<unknown> = Promise.resolve();
    await testDb.db.transaction(async (tx) => {
      await tx.select().from(scoreImportLock).for('update');
      waiting = update(id, 'Besetzung neu', known).then(() => (changed = true));
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(changed).toBe(false);
    });
    await waiting;
    expect(changed).toBe(true);
  });
});
