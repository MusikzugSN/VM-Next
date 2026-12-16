import { BROWSER_PRINT_PAGE_LIMIT, CSRF_HEADER, PRINT_MAX_PAGES } from '@vm-web/shared';
import { eq } from 'drizzle-orm';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { ensemblePrintRules, sheets } from '../db/schema';
import { PrintRulesService } from '../print-rules/print-rules.service';
import { PrintRulesRepository } from '../print-rules/print-rules.repository';
import { MeRepository } from '../me/me.repository';
import { MeService } from '../me/me.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { FILE_STORAGE } from '../storage/file-storage';
import { FsFileStorage } from '../storage/fs-file-storage';
import { addDays, LibraryBuilder } from '../testing/library-builder';
import { createTestApp, type TestApp } from '../testing/test-app';
import { createTestDatabase, TEST_DATABASE_URL, type TestDatabase } from '../testing/test-database';
import { todayIn } from '../common/time/today';
import { DownloadsController } from './downloads.controller';
import { DownloadsRepository } from './downloads.repository';
import { DownloadsService } from './downloads.service';
import { OutputService } from './output.service';
import { PrintJobController } from './print-job.controller';
import { PrintController } from './print.controller';
import { PrintService } from './print.service';

function readZip(zip: Buffer): { name: string; data: Buffer }[] {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const entries: { name: string; data: Buffer }[] = [];
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLength = zip.readUInt16LE(p + 28);
    const extraLength = zip.readUInt16LE(p + 30);
    const commentLength = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.subarray(p + 46, p + 46 + nameLength).toString('utf8');
    expect(method).toBe(0);
    const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    entries.push({ name, data: zip.subarray(dataStart, dataStart + size) });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function pdf(pages: number, label: string): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle(label);
  for (let i = 0; i < pages; i++) doc.addPage([600, 800]).drawText(`${label} ${i + 1}`, { x: 40, y: 700 });
  return Buffer.from(await doc.save());
}

describe.skipIf(!TEST_DATABASE_URL)('Druck und Download (TEST_DATABASE_URL)', () => {
  let testDb: TestDatabase;
  let t: TestApp;
  let storageDir: string;
  let storage: FsFileStorage;
  const ids = {} as Record<string, string>;
  const today = todayIn('Europe/Berlin');

  beforeAll(async () => {
    testDb = await createTestDatabase('downloads');
    storageDir = await mkdtemp(join(tmpdir(), 'vmweb-dl-'));
    storage = new FsFileStorage(storageDir);
    await storage.init();
    const b = new LibraryBuilder(testDb.db);

    ids.root = await b.ensemble('Verein', null);
    ids.orchestra = await b.ensemble('Hauptorchester', ids.root);
    ids.youth = await b.ensemble('Jugendorchester', ids.root);
    await b.settings(ids.orchestra);

    const musician = await b.role('Musiker:in', ['sheet.upload']);
    const printer = await b.role('Druckwart:in', ['score.view', 'folder.view', 'event.view', 'ensemble.print-setup']);
    ids.anna = await b.user('Anna');
    ids.ben = await b.user('Ben');
    ids.pia = await b.user('Pia');
    await b.member(ids.anna, ids.orchestra, musician);
    await b.member(ids.ben, ids.youth, musician);
    await b.member(ids.pia, ids.youth, printer);

    const trumpet = await b.instrument('Trompete');
    const flugel = await b.instrument('Flügelhorn');
    ids.tp1 = await b.voice(trumpet, 'Trompete 1 in B');
    ids.tp2 = await b.voice(trumpet, 'Trompete 2 in B');
    ids.flh1 = await b.voice(flugel, 'Flügelhorn 1 in B');
    await b.substitutes(ids.tp1, [ids.flh1]);
    await b.profileVoices(ids.anna, [ids.tp1]);

    ids.march = await b.score('Alte Kameraden');
    ids.polka = await b.score('Böhmischer Traum');
    ids.hymn = await b.score('Highland Cathedral');
    ids.secret = await b.score('Geheim/Stück');
    const files: [string, string, string, number][] = [
      ['marchTp1', ids.march, ids.tp1, 1],
      ['marchFlh1', ids.march, ids.flh1, 2],
      ['polkaFlh1', ids.polka, ids.flh1, 2],
      ['hymnTp2', ids.hymn, ids.tp2, 3],
      ['secretTp1', ids.secret, ids.tp1, 1],
    ];
    for (const [key, scoreId, voiceId, pages] of files) {
      ids[key] = await b.sheet(scoreId, voiceId, pages);
      await storage.write(`sheets/${ids[key]}.pdf`, await pdf(pages, key));
    }

    ids.marschbuch = await b.folder(ids.orchestra, 'Marschbuch');
    await b.inFolder(ids.marschbuch, [
      [ids.march, '2'],
      [ids.polka, '10'],
      [ids.hymn, '1'],
    ]);
    ids.hidden = await b.folder(ids.orchestra, 'Entwürfe', false);
    await b.inFolder(ids.hidden, [[ids.secret, '1']]);
    ids.youthHidden = await b.folder(ids.youth, 'Jugend intern', false);
    await b.inFolder(ids.youthHidden, [[ids.polka, '1']]);
    ids.huge = await b.score('Sinfonie');
    await b.sheet(ids.huge, ids.tp1, PRINT_MAX_PAGES + 1);
    ids.hugeFolder = await b.folder(ids.orchestra, 'Sinfoniekonzert');
    await b.inFolder(ids.hugeFolder, [[ids.huge, '1']]);

    await b.lineup(ids.orchestra, [ids.tp1, ids.tp2], [2, 1]);
    ids.oratorio = await b.score('Oratorium');
    await b.sheet(ids.oratorio, ids.tp1, 30);

    ids.concert = await b.event(ids.orchestra, 'Konzert', addDays(today, 3));
    await b.setlist(ids.concert, [ids.polka, ids.march]);

    t = await createTestApp(
      {
        controllers: [DownloadsController, PrintController, PrintJobController],
        providers: [DownloadsRepository, DownloadsService, PrintService, OutputService, MeRepository, MeService, ClubSettingsRepository, PrintRulesService, PrintRulesRepository],
      },
      { database: testDb.db, providers: [{ provide: FILE_STORAGE, useValue: storage }], config: { APP_TIMEZONE: 'Europe/Berlin' } },
    );
  });

  afterAll(async () => {
    await t?.close();
    await testDb?.close();
    if (storageDir) await rm(storageDir, { recursive: true, force: true });
  });

  type Who = 'anna' | 'ben' | 'pia';
  const fetchAs = async (who: Who | null, path: string, body?: unknown, opts: { csrf?: boolean } = {}) => {
    const headers: Record<string, string> = who ? await t.loginAs({ userId: ids[who] }) : {};
    if (opts.csrf === false) delete headers[CSRF_HEADER];
    const init: RequestInit = { headers };
    if (body !== undefined) {
      init.method = 'POST';
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${t.baseUrl}/${path}`, init);
    return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
  };
  const fileName = (headers: Headers) => decodeURIComponent((headers.get('content-disposition') ?? '').split("UTF-8''")[1] ?? '');
  const json = (r: { bytes: Buffer }) => JSON.parse(r.bytes.toString('utf8'));

  describe('single PDF (M-6)', () => {
    it('downloads a sheet with „Titel – Stimme.pdf“, with folder context „Nr – Titel – Stimme.pdf“', async () => {
      const plain = await fetchAs('anna', `me/sheets/${ids.marchTp1}/pdf`);
      expect(plain.status).toBe(200);
      expect(plain.headers.get('content-type')).toBe('application/pdf');
      expect(plain.headers.get('content-disposition')).toMatch(/^attachment;/);
      expect(fileName(plain.headers)).toBe('Alte Kameraden – Trompete 1 in B.pdf');
      expect((await PDFDocument.load(plain.bytes)).getTitle()).toBe('marchTp1');

      const numbered = await fetchAs('anna', `me/sheets/${ids.marchTp1}/pdf?folderId=${ids.marschbuch}&disposition=inline`);
      expect(fileName(numbered.headers)).toBe('2 – Alte Kameraden – Trompete 1 in B.pdf');
      expect(numbered.headers.get('content-disposition')).toMatch(/^inline;/);
    });

    it('allows other voices of visible scores (M-2) but nothing outside Mein Bereich', async () => {
      expect((await fetchAs('anna', `me/sheets/${ids.hymnTp2}/pdf`)).status).toBe(200);
      expect((await fetchAs('anna', `me/sheets/${ids.secretTp1}/pdf`)).status).toBe(404);
      expect((await fetchAs('ben', `me/sheets/${ids.marchTp1}/pdf`)).status).toBe(404);
      expect((await fetchAs('anna', `me/sheets/${ids.marchTp1}/pdf?folderId=${ids.hidden}`)).status).toBe(404);
      expect((await fetchAs('pia', `me/sheets/${ids.marchTp1}/pdf`)).status).toBe(404);
      expect((await fetchAs(null, `me/sheets/${ids.marchTp1}/pdf`)).status).toBe(401);
    });
  });

  describe('ZIP (M-6, F-7)', () => {
    it('zips a folder in number order, one PDF per score, substitute as fallback', async () => {
      const res = await fetchAs('anna', `me/folders/${ids.marschbuch}/zip`);
      expect(res.headers.get('content-type')).toBe('application/zip');
      expect(fileName(res.headers)).toBe('Marschbuch – Trompete 1 in B.zip');
      const entries = readZip(res.bytes);
      expect(entries.map((e) => e.name)).toEqual(['2 – Alte Kameraden – Trompete 1 in B.pdf', '10 – Böhmischer Traum – Flügelhorn 1 in B.pdf']);
      expect((await PDFDocument.load(entries[0].data)).getTitle()).toBe('marchTp1');
    });

    it('follows the voice switch and the substitute mode', async () => {
      const tp2 = readZip((await fetchAs('anna', `me/folders/${ids.marschbuch}/zip?voiceId=${ids.tp2}`)).bytes);
      expect(tp2.map((e) => e.name)).toEqual(['1 – Highland Cathedral – Trompete 2 in B.pdf']);
      const all = readZip((await fetchAs('anna', `me/folders/${ids.marschbuch}/zip?substitutes=all`)).bytes);
      expect(all.map((e) => e.name)).toEqual([
        '2 – Alte Kameraden – Trompete 1 in B.pdf',
        '2 – Alte Kameraden – Flügelhorn 1 in B.pdf',
        '10 – Böhmischer Traum – Flügelhorn 1 in B.pdf',
      ]);
      expect(readZip((await fetchAs('anna', `me/folders/${ids.marschbuch}/zip?substitutes=none`)).bytes)).toHaveLength(1);
    });

    it('numbers event ZIPs by setlist position', async () => {
      const res = await fetchAs('anna', `me/events/${ids.concert}/zip`);
      expect(fileName(res.headers)).toBe(`${addDays(today, 3)} Konzert – Trompete 1 in B.zip`);
      expect(readZip(res.bytes).map((e) => e.name)).toEqual(['01 – Böhmischer Traum – Flügelhorn 1 in B.pdf', '02 – Alte Kameraden – Trompete 1 in B.pdf']);
    });

    it('zips a selection, with folder numbers as context and without CSRF refused', async () => {
      const withContext = await fetchAs('anna', 'me/downloads/selection-zip', { scoreIds: [ids.polka, ids.march], folderId: ids.marschbuch });
      expect(withContext.status).toBe(200);
      expect(readZip(withContext.bytes).map((e) => e.name)).toEqual(['2 – Alte Kameraden – Trompete 1 in B.pdf', '10 – Böhmischer Traum – Flügelhorn 1 in B.pdf']);
      const plain = await fetchAs('anna', 'me/downloads/selection-zip', { scoreIds: [ids.polka] });
      expect(fileName(plain.headers)).toBe('Auswahl – Trompete 1 in B.zip');
      expect(readZip(plain.bytes).map((e) => e.name)).toEqual(['Böhmischer Traum – Flügelhorn 1 in B.pdf']);
      expect((await fetchAs('anna', 'me/downloads/selection-zip', { scoreIds: [ids.secret] })).status).toBe(404);
      expect((await fetchAs('anna', 'me/downloads/selection-zip', { scoreIds: [ids.march] }, { csrf: false })).status).toBe(403);
    });

    it('answers 404 for folders and events outside Mein Bereich', async () => {
      expect((await fetchAs('anna', `me/folders/${ids.hidden}/zip`)).status).toBe(404);
      expect((await fetchAs('ben', `me/events/${ids.concert}/zip`)).status).toBe(404);
    });

    it('keeps view permissions out of ZIP downloads and refuses anonymous calls', async () => {
      expect((await fetchAs('pia', `me/folders/${ids.youthHidden}/zip`)).status).toBe(404);
      expect((await fetchAs('pia', 'me/downloads/selection-zip', { scoreIds: [ids.secret] })).status).toBe(404);
      expect((await fetchAs('ben', 'me/downloads/selection-zip', { scoreIds: [ids.polka], folderId: ids.marschbuch })).status).toBe(404);
      expect((await fetchAs(null, `me/folders/${ids.marschbuch}/zip`)).status).toBe(401);
      expect((await fetchAs(null, `me/events/${ids.concert}/zip`)).status).toBe(401);
    });

    it('leaves out files missing in storage instead of failing the whole ZIP', async () => {
      const [row] = await testDb.db.select().from(sheets).where(eq(sheets.id, ids.polkaFlh1));
      const backup = await storage.read(row.fileKey);
      const chunks: Buffer[] = [];
      for await (const c of backup) chunks.push(c as Buffer);
      await storage.delete(row.fileKey);
      try {
        const entries = readZip((await fetchAs('anna', `me/folders/${ids.marschbuch}/zip`)).bytes);
        expect(entries.map((e) => e.name)).toEqual(['2 – Alte Kameraden – Trompete 1 in B.pdf']);
      } finally {
        await storage.write(row.fileKey, Buffer.concat(chunks));
      }
    });
  });

  describe('print (D-1, D-2, D-3, D-6, F-9)', () => {
    const printJob = async (who: Who | null, body: Record<string, unknown>, opts: { csrf?: boolean } = {}) => fetchAs(who, 'print/print-job', body, opts);
    const document = (token: string, index: number) => fetchAs(null, `print/print-job/${token}/documents/${index}`);

    it('plans by the default rules, sheets per piece, page limit and missing scores', async () => {
      const plan = json(await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.marschbuch}`));
      expect(plan).toEqual({
        totalPages: 3,
        pageLimit: BROWSER_PRINT_PAGE_LIMIT,
        route: 'browser',
        layout: 'standard',
        march: null,
        rules: {
          source: null,
          items: [
            { fromPages: 1, mode: 'simplex', paper: 'a4' },
            { fromPages: 2, mode: 'duplex', paper: 'a4' },
          ],
        },
        lineup: null,
        canEditSetup: false,
        setupEnsembleId: ids.orchestra,
        documents: [
          expect.objectContaining({
            copies: 1,
            number: '2',
            title: 'Alte Kameraden',
            kind: 'own',
            pages: 1,
            mode: 'simplex',
            paper: 'a4',
            sheets: 1,
          }),
          expect.objectContaining({
            number: '10',
            title: 'Böhmischer Traum',
            kind: 'substitute',
            pages: 2,
            mode: 'duplex',
            paper: 'a4',
            sheets: 1,
          }),
        ],
        missing: [expect.objectContaining({ scoreId: ids.hymn, title: 'Highland Cathedral', voice: expect.objectContaining({ id: ids.tp1 }) })],
      });
      const all = json(await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.marschbuch}&substitutes=all`));
      expect(all).toMatchObject({ totalPages: 5, route: 'browser' });
      expect(json(await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.hugeFolder}`))).toMatchObject({ pageLimit: 5, route: 'print-service' });
    });

    it('names a missing voice although another chosen voice is printed', async () => {
      const plan = json(await fetchAs('anna', `print/print-plan?scope=score&scoreId=${ids.polka}&voiceId=${ids.tp1}&voiceId=${ids.flh1}`));
      expect(plan.documents).toHaveLength(1);
      expect(plan.missing).toEqual([expect.objectContaining({ scoreId: ids.polka, voice: expect.objectContaining({ id: ids.tp1 }) })]);
    });

    it('creates a print job with one document per piece and serves each by token without a session', async () => {
      const res = await printJob('anna', { scope: 'folder', folderId: ids.marschbuch });
      expect(res.status).toBe(200);
      const job = json(res);
      expect(job.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(job.layout).toBe('standard');
      expect(job.documents).toEqual([
        expect.objectContaining({ index: 0, number: '2', title: 'Alte Kameraden', pages: 1, mode: 'simplex', paper: 'a4', copies: 1 }),
        expect.objectContaining({ index: 1, number: '10', title: 'Böhmischer Traum', pages: 2, mode: 'duplex', paper: 'a4', copies: 1 }),
      ]);

      const first = await document(job.token, 0);
      expect(first.status).toBe(200);
      expect(first.headers.get('content-type')).toBe('application/pdf');
      expect(first.headers.get('vmweb-print-sides')).toBe('one-sided');
      expect(first.headers.get('vmweb-print-media')).toBe('A4');
      expect(fileName(first.headers)).toBe('2 – Alte Kameraden – Trompete 1 in B.pdf');
      expect((await PDFDocument.load(first.bytes)).getPageCount()).toBe(1);

      const second = await document(job.token, 1);
      expect(second.headers.get('vmweb-print-sides')).toBe('two-sided-long-edge');
      const doc = await PDFDocument.load(second.bytes);
      expect(doc.getPageCount()).toBe(2);
      expect(doc.getPages().every((p) => Math.round(p.getWidth()) === 595 && Math.round(p.getHeight()) === 842)).toBe(true);

      expect((await document(job.token, 2)).status).toBe(404);
      expect((await document('A'.repeat(43), 0)).status).toBe(404);
      expect((await document('kurz', 0)).status).toBe(400);
    });

    it('closes a print job only for its owner', async () => {
      const job = json(await printJob('anna', { scope: 'score', scoreId: ids.march }));
      expect((await fetchAs('ben', `print/print-job/${job.token}/close`, {})).status).toBe(404);
      expect((await fetchAs('anna', `print/print-job/${job.token}/close`, {}, { csrf: false })).status).toBe(403);
      expect((await fetchAs('anna', `print/print-job/${job.token}/close`, {})).status).toBe(204);
      expect((await document(job.token, 0)).status).toBe(404);
      expect((await fetchAs('anna', `print/print-job/${job.token}/close`, {})).status).toBe(204);
    });

    it('lists the ensembles whose print setup the caller may change and links the plan to it (R-3, D-6)', async () => {
      expect(json(await fetchAs('pia', 'print/setup-ensembles'))).toEqual({ items: [{ id: ids.youth, name: 'Jugendorchester' }] });
      expect(json(await fetchAs('anna', 'print/setup-ensembles'))).toEqual({ items: [] });
      expect((await fetchAs(null, 'print/setup-ensembles')).status).toBe(401);
      const youth = json(await fetchAs('pia', `print/print-plan?scope=folder&folderId=${ids.youthHidden}&voiceId=${ids.flh1}`));
      expect(youth).toMatchObject({ canEditSetup: true, setupEnsembleId: ids.youth });
      const single = json(await fetchAs('pia', `print/print-plan?scope=score&scoreId=${ids.secret}&voiceId=${ids.tp1}`));
      expect(single).toMatchObject({ canEditSetup: false, setupEnsembleId: ids.root });
    });

    it('plans a march book as one card per page on A4 sheets, counting output pages (D-2, D-8)', async () => {
      const plan = json(await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.marschbuch}&layout=march`));
      expect(plan).toMatchObject({
        layout: 'march',
        totalPages: 2,
        route: 'browser',
        march: { cards: 3, sheets: 2, blocks: 1, card: { widthMm: 175, heightMm: 125 } },
      });
      expect(plan.documents.map((d: { cards: number; mode: string }) => [d.cards, d.mode])).toEqual([
        [1, 'simplex'],
        [2, 'simplex'],
      ]);
    });

    it('prints a march book single-sided in cut-and-stack blocks on A4 portrait, also when the rules say double-sided (D-8)', async () => {
      await testDb.db.insert(ensemblePrintRules).values([{ ensembleId: ids.orchestra, fromPages: 1, mode: 'duplex', paper: 'a3' }]);
      const job = json(await printJob('anna', { scope: 'folder', folderId: ids.marschbuch, layout: 'march' }));
      expect(job.layout).toBe('march');
      expect(job.documents).toEqual([{ kind: 'march-block', index: 0, block: 1, firstSheet: 1, lastSheet: 2, cards: 3, pages: 2, mode: 'simplex', paper: 'a4', copies: 1 }]);
      const block = await document(job.token, 0);
      expect(block.status).toBe(200);
      expect(block.headers.get('vmweb-print-sides')).toBe('one-sided');
      expect(block.headers.get('vmweb-print-media')).toBe('A4');
      expect(fileName(block.headers)).toBe('marschbuch-1-2.pdf');
      const pdf = await PDFDocument.load(block.bytes);
      expect(pdf.getPages().map((p) => [Math.round(p.getWidth()), Math.round(p.getHeight())])).toEqual([
        [595, 842],
        [595, 842],
      ]);
      expect((await document(job.token, 1)).status).toBe(404);
      await testDb.db.delete(ensemblePrintRules);
    });

    it('prints a piece on A3 when its rule says so (D-1, D-6)', async () => {
      await testDb.db.insert(ensemblePrintRules).values([
        { ensembleId: ids.orchestra, fromPages: 1, mode: 'simplex', paper: 'a4' },
        { ensembleId: ids.orchestra, fromPages: 2, mode: 'duplex', paper: 'a3' },
      ]);
      const job = json(await printJob('anna', { scope: 'folder', folderId: ids.marschbuch }));
      expect(job.documents.map((d: { paper: string }) => d.paper)).toEqual(['a4', 'a3']);
      const a3 = await document(job.token, 1);
      expect(a3.headers.get('vmweb-print-media')).toBe('A3');
      const [page] = (await PDFDocument.load(a3.bytes)).getPages();
      expect([Math.round(page.getWidth()), Math.round(page.getHeight())]).toEqual([842, 1191]);
      expect((await document(job.token, 0)).headers.get('vmweb-print-media')).toBe('A4');
      await testDb.db.delete(ensemblePrintRules);
    });

    it('applies the print rules of the folder ensemble, inherited by sub-ensembles (D-6, F-3)', async () => {
      await testDb.db.insert(ensemblePrintRules).values([{ ensembleId: ids.root, fromPages: 1, mode: 'simplex' }]);
      const plan = json(await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.marschbuch}`));
      expect(plan).toMatchObject({ totalPages: 3, rules: { source: { id: ids.root, name: 'Verein' } } });
      const job = json(await printJob('anna', { scope: 'folder', folderId: ids.marschbuch }));
      expect(job.documents.map((d: { mode: string }) => d.mode)).toEqual(['simplex', 'simplex']);
      expect((await document(job.token, 1)).headers.get('vmweb-print-sides')).toBe('one-sided');
      await testDb.db.delete(ensemblePrintRules);
    });

    it('lets view permissions print beyond Mein Bereich (F-9)', async () => {
      expect((await fetchAs('pia', `print/print-plan?scope=score&scoreId=${ids.secret}&voiceId=${ids.tp1}`)).status).toBe(200);
      const secret = json(await printJob('pia', { scope: 'score', scoreId: ids.secret, voiceId: [ids.tp1] }));
      expect(fileName((await document(secret.token, 0)).headers)).toBe('Geheim_Stück – Trompete 1 in B.pdf');
      expect((await fetchAs('pia', `print/print-plan?scope=folder&folderId=${ids.youthHidden}&voiceId=${ids.flh1}`)).status).toBe(200);
      expect((await fetchAs('pia', `print/print-plan?scope=folder&folderId=${ids.hidden}`)).status).toBe(404);
      expect((await fetchAs('ben', `print/print-plan?scope=score&scoreId=${ids.march}`)).status).toBe(404);
      expect((await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.hidden}`)).status).toBe(404);
    });

    it('prints events and selections only within the caller’s access (F-9)', async () => {
      const event = json(await fetchAs('anna', `print/print-plan?scope=event&eventId=${ids.concert}`));
      expect(event.documents.map((d: { number: string; title: string }) => `${d.number} ${d.title}`)).toEqual(['01 Böhmischer Traum', '02 Alte Kameraden']);
      expect((await printJob('anna', { scope: 'event', eventId: ids.concert })).status).toBe(200);
      expect((await fetchAs('pia', `print/print-plan?scope=event&eventId=${ids.concert}`)).status).toBe(404);
      expect((await printJob('ben', { scope: 'event', eventId: ids.concert })).status).toBe(404);

      expect((await fetchAs('pia', `print/print-plan?scope=selection&scoreIds=${ids.secret}&voiceId=${ids.tp1}`)).status).toBe(200);
      expect((await fetchAs('anna', `print/print-plan?scope=selection&scoreIds=${ids.secret}`)).status).toBe(404);
      expect((await printJob('anna', { scope: 'selection', scoreIds: [ids.secret] })).status).toBe(404);

      expect((await fetchAs(null, `print/print-plan?scope=folder&folderId=${ids.marschbuch}`)).status).toBe(401);
      expect((await printJob(null, { scope: 'folder', folderId: ids.marschbuch })).status).toBe(401);
      expect((await printJob('anna', { scope: 'folder', folderId: ids.marschbuch }, { csrf: false })).status).toBe(403);
    });

    describe('complete set (D-9)', () => {
      const lineupPlan = async (who: Who, query: string) => json(await fetchAs(who, `print/print-plan?voiceSet=lineup&${query}`));
      const docs = (plan: {
        documents: {
          title: string;
          voice: { id: string };
          kind: string;
          copies: number;
        }[];
      }) => plan.documents.map((d) => [d.title, d.voice.id, d.kind, d.copies]);

      it('prints every lineup voice in lineup order with its copies, substitutes as fallback and the rest as missing', async () => {
        const plan = await lineupPlan('anna', `scope=folder&folderId=${ids.marschbuch}`);
        expect(plan.lineup).toEqual({
          ensemble: { id: ids.orchestra, name: 'Hauptorchester' },
          voices: [
            { voice: expect.objectContaining({ id: ids.tp1 }), copies: 2 },
            { voice: expect.objectContaining({ id: ids.tp2 }), copies: 1 },
          ],
        });
        expect(docs(plan)).toEqual([
          ['Highland Cathedral', ids.tp2, 'own', 1],
          ['Alte Kameraden', ids.tp1, 'own', 2],
          ['Böhmischer Traum', ids.flh1, 'substitute', 2],
        ]);
        expect(plan.totalPages).toBe(3 + 2 * 1 + 2 * 2);
        expect(plan.missing.map((m: { scoreId: string; voice: { id: string } }) => [m.scoreId, m.voice.id])).toEqual([
          [ids.hymn, ids.tp1],
          [ids.march, ids.tp2],
          [ids.polka, ids.tp2],
        ]);
        const none = await lineupPlan('anna', `scope=folder&folderId=${ids.marschbuch}&substitutes=none`);
        expect(docs(none)).toEqual([
          ['Highland Cathedral', ids.tp2, 'own', 1],
          ['Alte Kameraden', ids.tp1, 'own', 2],
        ]);
      });

      it('takes copies from the dialog, where 0 leaves a voice out, and passes them to the print job', async () => {
        const plan = await lineupPlan('anna', `scope=folder&folderId=${ids.marschbuch}&copies=${ids.tp1}:0&copies=${ids.tp2}:4`);
        expect(docs(plan)).toEqual([['Highland Cathedral', ids.tp2, 'own', 4]]);
        expect(plan.missing.map((m: { voice: { id: string } }) => m.voice.id)).toEqual([ids.tp2, ids.tp2]);
        expect(plan.lineup.voices.map((v: { copies: number }) => v.copies)).toEqual([2, 1]);
        const job = json(
          await printJob('anna', {
            scope: 'folder',
            folderId: ids.marschbuch,
            voiceSet: 'lineup',
            copies: [`${ids.tp2}:3`],
          }),
        );
        expect(job.documents.map((d: { title: string; copies: number }) => [d.title, d.copies])).toEqual([
          ['Highland Cathedral', 3],
          ['Alte Kameraden', 2],
          ['Böhmischer Traum', 2],
        ]);
        expect(json(await fetchAs('anna', `print/print-plan?voiceSet=lineup&scope=folder&folderId=${ids.marschbuch}&copies=${ids.tp1}:21`)).status).toBe(400);
      });

      it('repeats the cards of every copy in a march book', async () => {
        const plan = await lineupPlan('anna', `scope=folder&folderId=${ids.marschbuch}&layout=march`);
        expect(plan.march.cards).toBe(3 + 2 * 1 + 2 * 2);
        expect(plan.documents.every((d: { copies: number }) => d.copies === 1)).toBe(true);
      });

      it('uses the chosen ensemble for single scores, else the default ensemble, and refuses unknown ones', async () => {
        const byDefault = await lineupPlan('pia', `scope=score&scoreId=${ids.secret}`);
        expect(byDefault.lineup.ensemble.id).toBe(ids.orchestra);
        expect(docs(byDefault)).toEqual([['Geheim/Stück', ids.tp1, 'own', 2]]);
        const youth = await lineupPlan('pia', `scope=score&scoreId=${ids.secret}&ensembleId=${ids.youth}`);
        expect(youth).toMatchObject({
          lineup: { ensemble: { id: ids.youth }, voices: [] },
          documents: [],
          canEditSetup: true,
          setupEnsembleId: ids.youth,
        });
        const unknown = '0193f2a4-5b6c-7d8e-9f01-23456789abcd';
        expect((await fetchAs('pia', `print/print-plan?voiceSet=lineup&scope=score&scoreId=${ids.secret}&ensembleId=${unknown}`)).status).toBe(404);
      });

      it('reads a foreign lineup only with score.view, ensemble rights or membership', async () => {
        const foreign = `print/print-plan?voiceSet=lineup&scope=score&scoreId=${ids.march}&ensembleId=${ids.youth}`;
        expect((await fetchAs('anna', foreign)).status).toBe(404);
        expect((await printJob('anna', { scope: 'score', scoreId: ids.march, voiceSet: 'lineup', ensembleId: ids.youth })).status).toBe(404);
        const own = await lineupPlan('anna', `scope=score&scoreId=${ids.march}&ensembleId=${ids.orchestra}`);
        expect(own.lineup.ensemble.id).toBe(ids.orchestra);
      });

      it('counts pages times copies against the page limit of a print job', async () => {
        expect(
          (
            await printJob('pia', {
              scope: 'score',
              scoreId: ids.oratorio,
              voiceSet: 'lineup',
            })
          ).status,
        ).toBe(200);
        const res = await printJob('pia', {
          scope: 'score',
          scoreId: ids.oratorio,
          voiceSet: 'lineup',
          copies: [`${ids.tp1}:20`],
        });
        expect(res.status).toBe(413);
        expect(json(res).code).toBe('print-too-large');
      });
    });

    it('refuses a print job above the page limit instead of loading every sheet', async () => {
      const res = await printJob('anna', { scope: 'folder', folderId: ids.hugeFolder });
      expect(res.status).toBe(413);
      expect(json(res).code).toBe('print-too-large');
      expect((await fetchAs('anna', `print/print-plan?scope=folder&folderId=${ids.hugeFolder}`)).status).toBe(200);
    });

    it('validates the scope and refuses empty print jobs', async () => {
      expect(json(await fetchAs('anna', 'print/print-plan?scope=folder')).errors).toEqual([{ path: '/query/folderId', code: 'custom' }]);
      expect(json(await printJob('anna', { scope: 'folder' })).errors).toEqual([{ path: '/body/folderId', code: 'custom' }]);
      expect((await printJob('anna', { scope: 'score', scoreId: ids.hymn })).status).toBe(404);
    });
  });
});
