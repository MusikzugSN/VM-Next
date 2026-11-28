/** Width and height of a logo image, read from its header (S-4). `null` if the header is missing or unreadable. */
export interface ImageSize {
  width: number;
  height: number;
}

export function imageSize(bytes: Buffer, mime: string): ImageSize | null {
  try {
    switch (mime) {
      case 'image/png':
        return pngSize(bytes);
      case 'image/jpeg':
        return jpegSize(bytes);
      case 'image/webp':
        return webpSize(bytes);
      case 'image/svg+xml':
        return svgSize(bytes);
      default:
        return null;
    }
  } catch {
    // RangeError from a truncated header
    return null;
  }
}

function sized(width: number, height: number): ImageSize | null {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? { width, height } : null;
}

/** IHDR is always the first chunk: width and height at bytes 16 and 20. */
function pngSize(bytes: Buffer): ImageSize | null {
  if (bytes.subarray(12, 16).toString('latin1') !== 'IHDR') return null;
  return sized(bytes.readUInt32BE(16), bytes.readUInt32BE(20));
}

/** Walks the segments up to the first SOF (start of frame) marker. */
function jpegSize(bytes: Buffer): ImageSize | null {
  let i = 2;
  while (i + 9 <= bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    // markers without a length field
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      i += 2;
      continue;
    }
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return sized(bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5));
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return null;
}

/** Lossy (VP8), lossless (VP8L) and extended (VP8X) WebP. */
function webpSize(bytes: Buffer): ImageSize | null {
  const chunk = bytes.subarray(12, 16).toString('latin1');
  if (chunk === 'VP8 ') return sized(bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff);
  if (chunk === 'VP8L') {
    const b0 = bytes[21];
    const b1 = bytes[22];
    const b2 = bytes[23];
    const b3 = bytes[24];
    return sized(1 + (((b1 & 0x3f) << 8) | b0), 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)));
  }
  if (chunk === 'VP8X') return sized(1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3));
  return null;
}

/** `width`/`height` in absolute units on the root element, otherwise the `viewBox`. */
function svgSize(bytes: Buffer): ImageSize | null {
  const text = bytes.subarray(0, 64 * 1024).toString('utf8');
  const start = text.search(/<svg[\s>]/i);
  if (start < 0) return null;
  const end = text.indexOf('>', start);
  if (end < 0) return null;
  const tag = text.slice(start, end);

  const width = absoluteLength(attribute(tag, 'width'));
  const height = absoluteLength(attribute(tag, 'height'));
  if (width !== null && height !== null) return sized(width, height);

  const viewBox = attribute(tag, 'viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (viewBox?.length === 4) return sized(viewBox[2], viewBox[3]);
  return null;
}

function attribute(tag: string, name: string): string | null {
  // preceded by whitespace, so `stroke-width` does not count as `width`
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return match ? (match[1] ?? match[2]) : null;
}

/** Plain numbers and `px`; percentages and relative units say nothing about the aspect ratio. */
function absoluteLength(value: string | null): number | null {
  const match = value ? /^\s*([0-9]*\.?[0-9]+)\s*(px)?\s*$/i.exec(value) : null;
  return match ? Number(match[1]) : null;
}
