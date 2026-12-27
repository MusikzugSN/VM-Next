import type { ClaimStatus } from '@vm-web/shared';

export interface ClaimMailFacts {
  claim: string;
  amount: string;
  ensemble: string;
  submittedBy: string;
  reason: string;
  waived: boolean;
  link: string;
  club: string;
}

interface ClaimMailText {
  subject: string;
  lines: (facts: ClaimMailFacts) => string[];
}

const facts = ({ claim, amount }: ClaimMailFacts) => [`Zweck: ${claim}`, `Betrag: ${amount}`];

export const CLAIM_MAIL_TEXTS = {
  hiddenIban: '[IBAN entfernt]',
  forCash: {
    subject: 'Neue Erstattung wartet auf die Kasse',
    lines: (f) => [
      `${f.submittedBy} hat bei der Kasse „${f.ensemble}“ eine Erstattung eingereicht.`,
      '',
      ...facts(f),
      ...(f.waived ? [`${f.submittedBy} verzichtet auf das Geld und spendet den Betrag.`] : []),
      '',
      'Hier nimmst du sie an oder lehnst sie ab:',
    ],
  },
  forPerson: {
    approved: {
      subject: 'Deine Erstattung ist angenommen',
      lines: (f) => [
        `die Kasse „${f.ensemble}“ hat deine Erstattung angenommen.`,
        '',
        ...facts(f),
        '',
        f.waived ? 'Der Betrag wird als Spende gebucht, weil du auf das Geld verzichtet hast.' : 'Du bekommst eine weitere E-Mail, sobald die Auszahlung gebucht ist.',
        '',
        'Hier siehst du den Stand:',
      ],
    },
    rejected: {
      subject: 'Deine Erstattung ist abgelehnt',
      lines: (f) => [`die Kasse „${f.ensemble}“ hat deine Erstattung abgelehnt.`, '', ...facts(f), `Grund: ${f.reason}`, '', 'Hier siehst du die Erstattung und kannst eine neue einreichen:'],
    },
    paid: {
      subject: 'Deine Erstattung ist ausgezahlt',
      lines: (f) => [`die Kasse „${f.ensemble}“ hat deine Erstattung ausgezahlt.`, '', ...facts(f), '', 'Hier siehst du die Erstattung:'],
    },
    donated: {
      subject: 'Deine Spende ist gebucht',
      lines: (f) => [`die Kasse „${f.ensemble}“ hat deine Auslagen als Spende gebucht.`, '', ...facts(f), '', 'Hier siehst du die Erstattung:'],
    },
  },
  body: (name: string, lines: readonly string[], { link, club }: ClaimMailFacts) => [`Hallo ${name},`, '', ...lines, link, '', 'Viele Grüße', club].join('\n'),
} satisfies {
  hiddenIban: string;
  forCash: ClaimMailText;
  forPerson: Record<Exclude<ClaimStatus, 'submitted'>, ClaimMailText>;
  body: (name: string, lines: readonly string[], facts: ClaimMailFacts) => string;
};
