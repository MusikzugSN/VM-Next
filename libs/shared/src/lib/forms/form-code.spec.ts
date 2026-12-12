import { formCodeFromUrl, normalizeFormCode } from './form-code';
import { formCodeSchema } from './forms.schema';

describe('form codes (V-48)', () => {
  it('normalizes typed codes with or without prefix and separators', () => {
    expect(normalizeFormCode('ew-7k3q-9m2d')).toBe('EW-7K3Q-9M2D');
    expect(normalizeFormCode('7K3Q 9M2D')).toBe('EW-7K3Q-9M2D');
    expect(normalizeFormCode('EW7K3Q9M2D')).toBe('EW-7K3Q-9M2D');
  });

  it('rejects confusable characters and wrong lengths', () => {
    expect(normalizeFormCode('EW-7K3Q-9M2O')).toBeNull();
    expect(normalizeFormCode('EW-1K3Q-9M2D')).toBeNull();
    expect(normalizeFormCode('7K3Q9M2')).toBeNull();
  });

  it('reads the code from a scanned address', () => {
    expect(formCodeFromUrl('https://vm.example.org/einwilligung/EW-7K3Q-9M2D')).toBe('EW-7K3Q-9M2D');
    expect(formCodeFromUrl('EW-7K3Q-9M2D')).toBe('EW-7K3Q-9M2D');
  });

  it('parses codes in the schema', () => {
    expect(formCodeSchema.parse(' ew 7k3q 9m2d ')).toBe('EW-7K3Q-9M2D');
    expect(formCodeSchema.safeParse('EW-0000-0000').success).toBe(false);
  });
});
