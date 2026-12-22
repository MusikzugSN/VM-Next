import type { PDFDocumentProxy } from 'pdfjs-dist';

import { deferred } from '../../../testing/deferred';
import { PdfSession } from './pdf-session';

describe('PdfSession', () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve));

  function setup() {
    const tasks: { finish: (doc: PDFDocumentProxy) => void; fail: (error: Error) => void; destroy: ReturnType<typeof vi.fn> }[] = [];
    const getDocument = vi.fn(() => {
      const { promise, resolve, reject } = deferred<PDFDocumentProxy>();
      const destroy = vi.fn(async () => reject(new Error('destroyed')));
      tasks.push({ finish: resolve, fail: reject, destroy });
      return { promise, destroy };
    });
    const library = deferred<{ getDocument: never }>();
    const session = new PdfSession(() => library.promise);
    return { session, tasks, getDocument, libraryReady: () => library.resolve({ getDocument: getDocument as never }) };
  }

  it('does not open the document when it was closed while pdf.js was loading', async () => {
    const { session, getDocument, libraryReady } = setup();
    const opened = session.open('/a.pdf');
    await session.close();
    libraryReady();
    expect(await opened).toBeNull();
    expect(getDocument).not.toHaveBeenCalled();
  });

  it('frees the document when it is closed while loading', async () => {
    const { session, tasks, libraryReady } = setup();
    libraryReady();
    const opened = session.open(new Uint8Array([1]));
    await settled();
    await session.close();
    expect(await opened).toBeNull();
    expect(tasks[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('frees an open document exactly once', async () => {
    const { session, tasks, libraryReady } = setup();
    libraryReady();
    const opened = session.open('/a.pdf');
    await settled();
    const doc = {} as PDFDocumentProxy;
    tasks[0].finish(doc);
    expect(await opened).toBe(doc);
    await session.close();
    await session.close();
    expect(tasks[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('keeps only the latest of two documents', async () => {
    const { session, tasks, libraryReady } = setup();
    libraryReady();
    const first = session.open('/a.pdf');
    await settled();
    const second = session.open('/b.pdf');
    await settled();
    const doc = {} as PDFDocumentProxy;
    tasks[1].finish(doc);
    expect(await first).toBeNull();
    expect(await second).toBe(doc);
    expect(tasks[0].destroy).toHaveBeenCalledTimes(1);
    expect(tasks[1].destroy).not.toHaveBeenCalled();
  });

  it('opens nothing after it was disposed', async () => {
    const { session, getDocument, libraryReady } = setup();
    libraryReady();
    await session.dispose();
    expect(await session.open('/a.pdf')).toBeNull();
    expect(getDocument).not.toHaveBeenCalled();
  });

  it('reports a document that cannot be read', async () => {
    const { session, tasks, libraryReady } = setup();
    libraryReady();
    const opened = session.open('/a.pdf');
    await settled();
    tasks[0].fail(new Error('broken'));
    await expect(opened).rejects.toThrow('broken');
  });
});
