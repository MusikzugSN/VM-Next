import { lineupTemplateSchema } from './lineup-template';

const template = (voice: Record<string, unknown>) => ({
  version: 1,
  name: 'Test',
  instruments: [{ name: 'Trompete', voices: [{ name: 'Trompete 1', ...voice }] }],
});

describe('lineupTemplateSchema', () => {
  it('takes one copy per lineup voice unless the template says otherwise', () => {
    expect(lineupTemplateSchema.parse(template({})).instruments[0].voices[0]).toEqual({ name: 'Trompete 1', lineup: true, copies: 1 });
    expect(lineupTemplateSchema.parse(template({ copies: 3 })).instruments[0].voices[0].copies).toBe(3);
  });

  it('refuses copies outside 1 to 20', () => {
    expect(lineupTemplateSchema.safeParse(template({ copies: 0 })).success).toBe(false);
    expect(lineupTemplateSchema.safeParse(template({ copies: 21 })).success).toBe(false);
  });
});
