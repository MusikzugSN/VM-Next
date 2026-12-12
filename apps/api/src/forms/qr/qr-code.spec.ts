import { QrCode } from './qr-code';

function rows(qr: QrCode): string[] {
  return Array.from({ length: qr.size }, (_, y) => Array.from({ length: qr.size }, (_, x) => (qr.isDark(x, y) ? '1' : '0')).join(''));
}

describe('QrCode (V-48)', () => {
  it('matches a reference matrix for version 1, level M, mask 4', () => {
    expect(rows(QrCode.encode('VM-Web', { mask: 4 }))).toEqual([
      '111111101100001111111',
      '100000100010101000001',
      '101110100111101011101',
      '101110101100101011101',
      '101110101111101011101',
      '100000101110101000001',
      '111111101010101111111',
      '000000001000000000000',
      '100010111010111111001',
      '111010011010111001011',
      '010111100000110000010',
      '011011000101100101001',
      '001000100001001110001',
      '000000001111100001001',
      '111111101111001110010',
      '100000100100011100001',
      '101110101010111001101',
      '101110100110111011111',
      '101110100010110010100',
      '100000100111100010000',
      '111111101101001100001',
    ]);
  });

  it('picks the smallest version for the text', () => {
    expect(QrCode.encode('a').size).toBe(21);
    expect(QrCode.encode('https://vm.example.org/einwilligung/EW7K3Q9M2D').size).toBe(33);
    expect(QrCode.encode('x'.repeat(200)).size).toBe(57);
    expect(() => QrCode.encode('x'.repeat(300))).toThrow(RangeError);
  });

  it('draws the three finder patterns', () => {
    const qr = QrCode.encode('https://vm.example.org/einwilligung/EW7K3Q9M2D');
    const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
    const at = (x0: number, y0: number) => finder.map((_, dy) => finder[dy].split('').map((_, dx) => (qr.isDark(x0 + dx, y0 + dy) ? '1' : '0')).join(''));
    expect(at(0, 0)).toEqual(finder);
    expect(at(qr.size - 7, 0)).toEqual(finder);
    expect(at(0, qr.size - 7)).toEqual(finder);
  });
});
