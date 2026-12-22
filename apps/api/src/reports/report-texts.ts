import { germanDate } from '../members-core/documents/text-layout';

const ageLabel = (group: { min: number; max: number | null }) => (group.max === null ? `ab ${group.min}` : group.min === 0 ? `bis ${group.max}` : `${group.min}–${group.max}`);

export const REPORT_TEXTS = {
  ageLabel,
  incomplete: 'Unvollständig: Du hast das Recht dafür nicht in allen Ensembles.',
  genders: { female: 'w', male: 'm', diverse: 'd', unknown: 'o. A.' },
  withoutBirthDate: 'ohne Geburtsdatum',
  total: 'Gesamt',
  states: { valid: 'gültig', expiring: 'läuft ab', expired: 'abgelaufen' },
  association: {
    title: 'Verbandsstatistik',
    subtitle: (date: string) => `Bestand zum Stichtag ${germanDate(date)}`,
    file: (date: string) => `verbandsstatistik-${date}`,
    group: 'Altersgruppe',
    active: 'Aktiv',
    passive: 'Passiv',
  },
  development: {
    title: (year: number) => `Mitgliederentwicklung ${year}`,
    subtitle: (year: number) => `Zeitraum 01.01.${year} – 31.12.${year}`,
    file: (year: number) => `mitgliederentwicklung-${year}`,
    figure: 'Kennzahl',
    count: 'Anzahl',
    rows: { start: 'Bestand 01.01.', entries: 'Eintritte', withoutEntryDate: 'Neu erfasst ohne Eintrittsdatum', exits: 'Austritte', deaths: 'Todesfälle', end: 'Bestand 31.12.', net: 'Veränderung' },
    reasons: 'Austritte nach Grund',
    reason: 'Grund',
    noReason: 'ohne Angabe',
  },
  ageStructure: {
    title: 'Altersstruktur',
    subtitle: (date: string) => `Stand ${germanDate(date)}`,
    file: (date: string) => `altersstruktur-${date}`,
    group: 'Altersgruppe',
    summary: (average: number | null, youngest: number | null, oldest: number | null) =>
      average === null ? '' : `Durchschnittsalter ${String(average).replace('.', ',')} Jahre · jüngstes Mitglied ${youngest}, ältestes ${oldest}`,
  },
  birthdays: {
    title: (year: number) => `Geburtstage und Jubiläen ${year}`,
    subtitle: 'Nur Mitglieder mit Einwilligung in die Geburtstagsliste',
    file: (year: number) => `geburtstage-jubilaeen-${year}`,
    columns: ['Datum', 'Mitglied', 'Anlass'],
    kinds: { birthday: (years: number) => `${years}. Geburtstag`, anniversary: (years: number) => `${years} Jahre im Verein` },
  },
  voting: {
    title: 'Anwesenheits- und Stimmrechtsliste',
    subtitle: (date: string, minAge: number, count: number) => `Versammlung am ${germanDate(date)} · stimmberechtigt ab ${minAge} Jahren · ${count} Personen`,
    file: (date: string) => `stimmrechtsliste-${date}`,
    columns: ['Nr.', 'Name', 'Status', 'Geboren', 'Anwesend', 'Unterschrift'],
    notListed: { status: 'Status ohne Stimmrecht', age: 'zu jung', 'no-birth-date': 'ohne Geburtsdatum' },
    notListedHeading: 'Nicht aufgeführt',
  },
  qualifications: {
    title: 'Qualifikationsübersicht',
    subtitle: (date: string) => `Stand ${germanDate(date)}`,
    file: (date: string) => `qualifikationen-${date}`,
    columns: ['Mitglied', 'Qualifikation', 'Erworben', 'Gültig bis', 'Stand'],
    criminalHeading: 'Führungszeugnisse',
    criminalColumns: ['Mitglied', 'Eingesehen', 'Wiedervorlage', 'Stand'],
  },
  dataQuality: {
    title: 'Datenqualität',
    subtitle: (date: string) => `Stand ${germanDate(date)}`,
    file: (date: string) => `datenqualitaet-${date}`,
    columns: ['Mitglied', 'Was fehlt'],
    expiredHeading: 'Abgelaufene Nachweise',
    expiredColumns: ['Mitglied', 'Nachweis', 'Abgelaufen am'],
    kinds: {
      'missing-fields': 'Fehlende Pflichtangaben',
      'invalid-email': 'Ungültige E-Mail-Adresse',
      'minor-without-guardian': 'Minderjährig ohne erziehungsberechtigte Person',
      'no-membership': 'Keine Mitgliedschaft',
      'open-consents': 'Einwilligungen nicht erfasst',
    },
    fields: { birthDate: 'Geburtsdatum', entryDate: 'Eintritt', street: 'Straße', postalCode: 'PLZ', city: 'Ort' },
    deadlines: { 'training-proof': 'Ausbildungsnachweis', qualification: 'Qualifikation', 'criminal-record': 'Führungszeugnis' },
  },
} as const;
