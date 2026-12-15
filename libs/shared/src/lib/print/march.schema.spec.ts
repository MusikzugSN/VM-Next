import { A4_MM, MARCH_CARD_MM, MARCH_CROP_MARK_MM, mmToPt } from './march.schema';

describe('Marschbuch-Karte (D-8)', () => {
  it('passt zweimal übereinander mit Platz für die Schnittmarken auf A4 hoch', () => {
    const marks = MARCH_CROP_MARK_MM.offset + MARCH_CROP_MARK_MM.length;
    expect(2 * MARCH_CARD_MM.height + 2 * marks).toBeLessThanOrEqual(A4_MM.height - 10);
    expect(MARCH_CARD_MM.width + 2 * marks).toBeLessThanOrEqual(A4_MM.width - 10);
  });

  it('rechnet Millimeter in Punkte um', () => {
    expect(mmToPt(25.4)).toBe(72);
    expect(mmToPt(A4_MM.width)).toBeCloseTo(595.28, 1);
  });
});
