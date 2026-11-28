import { isSquareLogo } from '@vm-web/shared';
import { imageSize } from './image-size';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function png(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(17);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  return Buffer.concat([Buffer.from(SIGNATURE), ihdr]);
}

/** SOI, an APP0 segment, a fill byte and SOF2 (progressive). */
function jpeg(width: number, height: number): Buffer {
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(14)]);
  const sof = Buffer.alloc(19);
  sof.set([0xff, 0xc2, 0x00, 0x11, 0x08]);
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, Buffer.from([0xff]), sof]);
}

function webp(chunk: 'VP8 ' | 'VP8L' | 'VP8X', width: number, height: number): Buffer {
  const bytes = Buffer.alloc(40);
  bytes.write('RIFF', 0, 'latin1');
  bytes.write('WEBP', 8, 'latin1');
  bytes.write(chunk, 12, 'latin1');
  if (chunk === 'VP8 ') {
    bytes.writeUInt16LE(width, 26);
    bytes.writeUInt16LE(height, 28);
  } else if (chunk === 'VP8L') {
    const w = width - 1;
    const h = height - 1;
    bytes.writeUInt32LE(((w & 0x3fff) | ((h & 0x3fff) << 14)) >>> 0, 21);
  } else {
    bytes.writeUIntLE(width - 1, 24, 3);
    bytes.writeUIntLE(height - 1, 27, 3);
  }
  return bytes;
}

const svg = (attrs: string) => Buffer.from(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect/></svg>`);

describe('imageSize (S-4)', () => {
  it.each([
    ['png', png(512, 256), 'image/png', { width: 512, height: 256 }],
    ['jpeg', jpeg(1200, 1200), 'image/jpeg', { width: 1200, height: 1200 }],
    ['webp lossy', webp('VP8 ', 300, 200), 'image/webp', { width: 300, height: 200 }],
    ['webp lossless', webp('VP8L', 1024, 1024), 'image/webp', { width: 1024, height: 1024 }],
    ['webp extended', webp('VP8X', 4000, 3000), 'image/webp', { width: 4000, height: 3000 }],
    ['svg width/height', svg('width="64px" height="64" viewBox="0 0 10 20"'), 'image/svg+xml', { width: 64, height: 64 }],
    ['svg viewBox', svg('stroke-width="2" viewBox="0,0,24,48"'), 'image/svg+xml', { width: 24, height: 48 }],
    ['svg percent size falls back to viewBox', svg("width='100%' height='100%' viewBox='0 0 100 100'"), 'image/svg+xml', { width: 100, height: 100 }],
  ])('reads %s', (_, bytes, mime, size) => {
    expect(imageSize(bytes, mime)).toEqual(size);
  });

  it.each([
    ['truncated png', png(10, 10).subarray(0, 20), 'image/png'],
    ['png without IHDR', Buffer.from([...SIGNATURE, 0, 0, 0, 0]), 'image/png'],
    ['jpeg without SOF', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0]), 'image/jpeg'],
    ['svg without size', svg(''), 'image/svg+xml'],
    ['zero size', png(0, 0), 'image/png'],
  ])('returns null for %s', (_, bytes, mime) => {
    expect(imageSize(bytes, mime)).toBeNull();
  });
});

describe('isSquareLogo (S-4)', () => {
  it.each([
    [32, 32, true],
    [4096, 4096, true],
    [512, 509, true],
    [512, 500, false],
    [800, 200, false],
    [0, 0, false],
  ])('%i × %i → %s', (width, height, square) => {
    expect(isSquareLogo(width, height)).toBe(square);
  });
});
