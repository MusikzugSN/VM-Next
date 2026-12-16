import type { PDFDocument } from 'pdf-lib';

export interface PageSize {
  width: number;
  height: number;
}

export interface BitonalImage {
  width: number;
  height: number;
  deflated: Uint8Array;
}

type PdfLib = typeof import('pdf-lib');

export function addBitonalPage(lib: PdfLib, doc: PDFDocument, image: BitonalImage, size: PageSize): void {
  const dict = doc.context.obj({
    Type: 'XObject',
    Subtype: 'Image',
    Width: image.width,
    Height: image.height,
    ColorSpace: 'DeviceGray',
    BitsPerComponent: 1,
    Filter: 'FlateDecode',
    Length: image.deflated.length,
  });
  const ref = doc.context.register(lib.PDFRawStream.of(dict, Uint8Array.from(image.deflated)));
  const page = doc.addPage([size.width, size.height]);
  const name = page.node.newXObject('Scan', ref);
  page.pushOperators(
    lib.pushGraphicsState(),
    lib.concatTransformationMatrix(size.width, 0, 0, size.height, 0, 0),
    lib.drawObject(name),
    lib.popGraphicsState(),
  );
}

export async function addJpegPage(doc: PDFDocument, jpeg: Uint8Array, size: PageSize): Promise<void> {
  const image = await doc.embedJpg(jpeg);
  doc.addPage([size.width, size.height]).drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
}
