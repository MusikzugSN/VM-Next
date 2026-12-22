import { PRINT_DOCUMENT_MAX_BYTES } from '@vm-web/shared';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { PDFDocument } from 'pdf-lib';
import { InMemoryCacheService } from '../cache/in-memory-cache.service';
import { ProblemException } from '../common/problem-details/problem.exception';
import type { IFileStorage } from '../storage/file-storage';
import { PrintService } from './print.service';

async function onePage(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([600, 800]).drawText('1', { x: 40, y: 40 });
  return Buffer.from(await doc.save());
}

describe('PrintService.document (D-3)', () => {
  const token = 'T'.repeat(43);
  let cache: InMemoryCacheService;
  let release: () => void;
  let storage: IFileStorage;
  let service: PrintService;

  beforeEach(async () => {
    cache = new InMemoryCacheService();
    const pdf = await onePage();
    const gate = new Promise<void>((resolve) => (release = resolve));
    storage = { read: async () => (await gate, Readable.from([pdf])) } as unknown as IFileStorage;
    service = new PrintService(null as never, null as never, null as never, storage, cache, null as never);
    const documents = [0, 1, 2].map((i) => ({ fileKey: `f${i}`, sizeBytes: 100, mode: 'duplex', fileName: `${i}.pdf` }));
    documents.push({ fileKey: 'big', sizeBytes: PRINT_DOCUMENT_MAX_BYTES + 1, mode: 'duplex', fileName: 'big.pdf' });
    await cache.set(`print-job:${createHash('sha256').update(token).digest('hex')}`, { userId: 'u', documents }, 60);
  });

  afterEach(() => cache.onModuleDestroy());

  it('prepares at most two documents at once and answers print-busy for the third', async () => {
    const first = service.document(token, 0);
    const second = service.document(token, 1);
    const third = await service.document(token, 2).catch((e: unknown) => e);
    expect(third).toBeInstanceOf(ProblemException);
    expect(third).toMatchObject({ status: 503, code: 'print-busy' });
    release();
    expect((await first).sides).toBe('two-sided-long-edge');
    await second;
    await expect(service.document(token, 2)).resolves.toMatchObject({ media: 'A4' });
  });

  it('refuses documents above the size limit and unknown indexes', async () => {
    release();
    await expect(service.document(token, 3)).rejects.toMatchObject({ status: 413 });
    await expect(service.document(token, 9)).rejects.toMatchObject({ status: 404 });
  });
});
