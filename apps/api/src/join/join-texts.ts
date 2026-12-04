export const JOIN_TEXTS = {
  confirm: {
    subject: (club: string) => `Bitte bestätige deinen Aufnahmeantrag beim ${club}`,
    text: (name: string, club: string, link: string, days: number) =>
      [
        `Hallo ${name},`,
        '',
        `danke für deinen Aufnahmeantrag beim ${club}. Bitte bestätige ihn mit diesem Link:`,
        '',
        link,
        '',
        `Der Link gilt ${days} Tage. Ohne Bestätigung löschen wir den Antrag danach.`,
        'Wenn du keinen Antrag gestellt hast, musst du nichts tun.',
        '',
        `Viele Grüße`,
        club,
      ].join('\n'),
  },
  rejected: {
    subject: (club: string) => `Dein Aufnahmeantrag beim ${club}`,
    text: (name: string, club: string, reason: string) =>
      [`Hallo ${name},`, '', `dein Aufnahmeantrag beim ${club} wurde leider abgelehnt.`, '', `Grund: ${reason}`, '', 'Bei Fragen antworte gern auf diese E-Mail.', '', 'Viele Grüße', club].join('\n'),
  },
} as const;
