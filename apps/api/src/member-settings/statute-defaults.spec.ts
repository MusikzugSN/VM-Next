import { statuteContentSchema } from '@vm-web/shared';
import { DEFAULT_STATUTE_CONTENT } from './statute-defaults';

describe('DEFAULT_STATUTE_CONTENT (V-5, V-6, V-7, V-10, V-49)', () => {
  it('is valid content', () => {
    expect(statuteContentSchema.safeParse(DEFAULT_STATUTE_CONTENT).success).toBe(true);
  });

  it('ships the standard template of the requirements', () => {
    expect(DEFAULT_STATUTE_CONTENT.models.map((m) => m.name)).toEqual(['Aktiv', 'Passiv', 'Jugend', 'Familie', 'Fördernd', 'Ehrenmitglied']);
    expect(DEFAULT_STATUTE_CONTENT.models.find((m) => m.key === 'family')?.group).toEqual({ maxAdults: 2, maxChildren: 3 });
    expect(DEFAULT_STATUTE_CONTENT.statuses.map((s) => s.name)).toEqual(['Aktiv', 'Passiv', 'Ausgetreten']);
    expect(DEFAULT_STATUTE_CONTENT.ageLimits).toMatchObject({ childUntil: 18, trainingUntil: 25, referenceDate: '01-01' });
    expect(DEFAULT_STATUTE_CONTENT.federation.reportedFields).toEqual(['name', 'birthDate', 'entryDate', 'status']);
  });
});
