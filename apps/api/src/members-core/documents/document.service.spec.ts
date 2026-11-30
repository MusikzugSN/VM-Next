import ExcelJS from 'exceljs';
import { PDFDocument } from 'pdf-lib';
import { Readable } from 'node:stream';
import type { ClubSettingsRepository } from '../../settings/club-settings.repository';
import type { IFileStorage } from '../../storage/file-storage';
import { DocumentService } from './document.service';

const settings = { get: async () => ({ clubName: 'Musikverein Testdorf', logoFileKey: null, logoMime: null }) } as unknown as ClubSettingsRepository;
const storage = { read: async () => Readable.from([]) } as unknown as IFileStorage;

describe('DocumentService', () => {
  const service = new DocumentService(settings, storage);

  it('creates a PDF with header, footer and page breaks for long tables', async () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`Person ${i + 1}`, 'Aktiv', 'Grüße – „Test“ 🎺']);
    const bytes = await service.pdf({
      title: 'Stimmrechtsliste',
      subtitle: 'Jahreshauptversammlung',
      createdOn: '2026-11-30',
      blocks: [{ kind: 'heading', text: 'Mitglieder' }, { kind: 'paragraph', text: 'Alle Stimmberechtigten.' }, { kind: 'table', columns: ['Name', 'Status', 'Notiz'], rows }],
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toBe('Stimmrechtsliste');
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });

  it('creates an XLSX workbook with a bold, frozen header row', async () => {
    const buffer = await service.xlsx([{ name: 'Liste', columns: [{ header: 'Name' }, { header: 'Alter' }], rows: [['Anna', 34], ['Ben', null]] }]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet('Liste');
    expect(sheet?.getRow(1).values).toEqual([undefined, 'Name', 'Alter']);
    expect(sheet?.getRow(2).values).toEqual([undefined, 'Anna', 34]);
    expect(sheet?.getRow(1).font?.bold).toBe(true);
    expect(sheet?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });
});
