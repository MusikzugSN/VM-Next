import { EMPTY_RECIPIENT_FILTER, recipientFilterSchema, renderMailText, unknownPlaceholders } from './mailing.schema';

describe('mail placeholders (V-45)', () => {
  const values = { anrede: 'Liebe Anna', vorname: 'Anna', nachname: 'Becker', kind_vorname: 'Ben' };

  it('fills known placeholders and keeps other braces', () => {
    expect(renderMailText('{anrede},\nbitte melde {kind_vorname} an. {unbekannt}', values)).toBe('Liebe Anna,\nbitte melde Ben an. {unbekannt}');
  });

  it('lists unknown placeholders once', () => {
    expect(unknownPlaceholders('{vorname} {name} {name} {Vorname}')).toEqual(['name']);
  });

  it('rejects a maximum age below the minimum', () => {
    expect(recipientFilterSchema.safeParse({ ...EMPTY_RECIPIENT_FILTER, minAge: 30, maxAge: 20 }).success).toBe(false);
    expect(recipientFilterSchema.safeParse({ ...EMPTY_RECIPIENT_FILTER, minAge: 20, maxAge: 30 }).success).toBe(true);
  });
});
