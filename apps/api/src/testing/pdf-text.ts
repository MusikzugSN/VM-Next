import { decodePDFRawStream, PDFDocument, PDFRawStream } from 'pdf-lib';

const WINDOWS_1252 = new TextDecoder('windows-1252');

export async function pdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  return doc.context
    .enumerateIndirectObjects()
    .flatMap(([, object]) => (object instanceof PDFRawStream ? [Buffer.from(decodePDFRawStream(object).decode()).toString('latin1')] : []))
    .flatMap((content) => [...content.matchAll(/<([0-9A-F]+)> Tj/g)])
    .map(([, hex]) => WINDOWS_1252.decode(Buffer.from(hex, 'hex')))
    .join(' ');
}
