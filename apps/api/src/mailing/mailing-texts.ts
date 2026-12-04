export const MAILING_TEXTS = {
  salutation: (gender: string | null, firstName: string) => (gender === 'female' ? `Liebe ${firstName}` : gender === 'male' ? `Lieber ${firstName}` : `Hallo ${firstName}`),
  unsubscribe: (clubName: string, link: string) => `\n\n--\nDiese E-Mail kommt vom ${clubName}. Du möchtest solche E-Mails nicht mehr bekommen? Abbestellen: ${link}`,
  testPrefix: '[Test] ',
  childNames: (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`),
  export: {
    file: 'empfaenger.xlsx',
    sheet: 'Empfänger',
    columns: ['Name', 'E-Mail', 'Empfängt als', 'Für'],
    via: { member: 'Mitglied', guardian: 'Erziehungsberechtigte Person' },
    excludedSheet: 'Ausgenommen',
    excludedColumns: ['Mitglied', 'Grund'],
    reasons: { 'no-email': 'keine E-Mail-Adresse', 'invalid-email': 'ungültige E-Mail-Adresse', 'no-consent': 'keine Einwilligung „E-Mail-Versand“' },
  },
  unsubscribedBy: 'Abmeldelink',
} as const;
