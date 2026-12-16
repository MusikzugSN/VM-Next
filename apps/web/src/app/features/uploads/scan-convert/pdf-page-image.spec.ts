import * as pdfLib from 'pdf-lib';
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { deflateSync } from 'node:zlib';

import { addBitonalPage, addJpegPage } from './pdf-page-image';

const JPEG_1PX = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  ),
  (c) => c.charCodeAt(0),
);

function images(doc: PDFDocument): PDFRawStream[] {
  return doc.context
    .enumerateIndirectObjects()
    .map(([, object]) => object)
    .filter((object): object is PDFRawStream => object instanceof PDFRawStream && object.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'));
}

describe('Seiten aus Scans bauen (N-10)', () => {
  it('stores black and white as a 1-bit Flate image covering the page', async () => {
    const doc = await PDFDocument.create();
    addBitonalPage(pdfLib, doc, { width: 16, height: 2, deflated: deflateSync(new Uint8Array([0xff, 0x00, 0x0f, 0xf0])) }, { width: 595, height: 842 });
    const loaded = await PDFDocument.load(await doc.save());
    expect(loaded.getPage(0).getSize()).toEqual({ width: 595, height: 842 });
    const [image] = images(loaded);
    const dict: PDFDict = image.dict;
    expect(dict.get(PDFName.of('BitsPerComponent'))?.toString()).toBe('1');
    expect(dict.get(PDFName.of('Filter'))).toBe(PDFName.of('FlateDecode'));
    expect(dict.get(PDFName.of('ColorSpace'))).toBe(PDFName.of('DeviceGray'));
    expect(dict.get(PDFName.of('Width'))?.toString()).toBe('16');
  });

  it('stores grayscale as JPEG (DCTDecode)', async () => {
    const doc = await PDFDocument.create();
    await addJpegPage(doc, JPEG_1PX, { width: 842, height: 595 });
    const loaded = await PDFDocument.load(await doc.save());
    expect(loaded.getPage(0).getSize()).toEqual({ width: 842, height: 595 });
    expect(images(loaded)[0].dict.get(PDFName.of('Filter'))).toBe(PDFName.of('DCTDecode'));
  });
});
