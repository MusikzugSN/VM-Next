import { grayToRgba, otsuThreshold, packBits, toGray } from './raster';

describe('Rasterbild umwandeln (N-10)', () => {
  it('turns RGBA into gray by luminance and treats transparency as white', () => {
    expect(Array.from(toGray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0], 4))).toEqual([76, 150, 29, 255]);
    expect(Array.from(grayToRgba(new Uint8Array([7])))).toEqual([7, 7, 7, 255]);
  });

  it('puts the Otsu threshold between ink and paper', () => {
    const gray = new Uint8Array([...Array(300).fill(20), ...Array(30).fill(40), ...Array(700).fill(230), ...Array(70).fill(210)]);
    const threshold = otsuThreshold(gray);
    expect(threshold).toBeGreaterThanOrEqual(40);
    expect(threshold).toBeLessThan(210);
  });

  it('packs one bit per pixel, white = 1, rows padded to whole bytes', () => {
    const width = 10;
    const gray = new Uint8Array([255, 0, 255, 0, 255, 0, 255, 0, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255]);
    expect(Array.from(packBits(gray, width, 2, 127))).toEqual([0b10101010, 0b11000000, 0b00000000, 0b01000000]);
  });
});
