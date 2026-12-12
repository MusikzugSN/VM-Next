export const HONOR_EXPORT_TEXTS = {
  title: (year: number) => `Ehrungen ${year}`,
  association: 'Meldung an den Verband',
  due: 'Fällig',
  awarded: 'Vergeben',
  columns: ['Mitglied', 'Ehrung', 'Vergibt', 'Datum', 'Stand', 'Einwilligung'],
  awarders: { federation: 'Verband', club: 'Verein' },
  states: { due: 'fällig', awarded: 'vergeben' },
  consent: { granted: 'erteilt', missing: 'fehlt', 'not-needed': 'nicht nötig' },
  file: (year: number, extension: string) => `ehrungen-${year}.${extension}`,
} as const;
