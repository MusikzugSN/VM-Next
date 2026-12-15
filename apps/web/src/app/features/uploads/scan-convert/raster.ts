export function toGray(rgba: ArrayLike<number>, pixels: number): Uint8Array {
  const gray = new Uint8Array(pixels);
  for (let p = 0, i = 0; p < pixels; p++, i += 4) {
    const alpha = rgba[i + 3] / 255;
    const luma = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    gray[p] = Math.round(luma * alpha + 255 * (1 - alpha));
  }
  return gray;
}

export function otsuThreshold(gray: Uint8Array): number {
  const histogram = new Float64Array(256);
  for (const value of gray) histogram[value]++;
  const total = gray.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * histogram[v];
  let background = 0;
  let backgroundSum = 0;
  let best = 0;
  let threshold = 127;
  for (let v = 0; v < 256; v++) {
    background += histogram[v];
    if (!background) continue;
    const foreground = total - background;
    if (!foreground) break;
    backgroundSum += v * histogram[v];
    const meanBackground = backgroundSum / background;
    const meanForeground = (sum - backgroundSum) / foreground;
    const between = background * foreground * (meanBackground - meanForeground) ** 2;
    if (between > best) {
      best = between;
      threshold = v;
    }
  }
  return threshold;
}

export function packBits(gray: Uint8Array, width: number, height: number, threshold: number): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const packed = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const out = y * rowBytes;
    for (let x = 0; x < width; x++) {
      if (gray[row + x] > threshold) packed[out + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return packed;
}

export function grayToRgba(gray: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const rgba = new Uint8ClampedArray(gray.length * 4);
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
    rgba[i] = rgba[i + 1] = rgba[i + 2] = gray[p];
    rgba[i + 3] = 255;
  }
  return rgba;
}
