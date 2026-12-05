import type { ImportField } from '@vm-web/shared';

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  memberNumber: 'Mitgliedsnummer',
  firstName: 'Vorname',
  lastName: 'Nachname',
  email: 'E-Mail',
  phone: 'Telefon',
  mobile: 'Handy',
  street: 'Straße',
  postalCode: 'PLZ',
  city: 'Ort',
  guardianFirstName: 'Erziehungsberechtigte Person Vorname',
  guardianLastName: 'Erziehungsberechtigte Person Nachname',
  guardianPhone: 'Erziehungsberechtigte Person Telefon',
  guardianEmail: 'Erziehungsberechtigte Person E-Mail',
  guardianStreet: 'Erziehungsberechtigte Person Straße',
  guardianPostalCode: 'Erziehungsberechtigte Person PLZ',
  guardianCity: 'Erziehungsberechtigte Person Ort',
  birthDate: 'Geburtsdatum',
  entryDate: 'Eintritt',
  statusSince: 'Status seit',
  consentDate: 'Einwilligungen vom',
  gender: 'Geschlecht',
  status: 'Status',
  model: 'Mitgliedschaft',
  ensembles: 'Ensembles',
};

export const consentHeader = (name: string) => `Einwilligung: ${name}`;

export const IMPORT_HEADER_ALIASES: Record<ImportField, readonly string[]> = {
  memberNumber: ['mitgliedsnummer', 'mitglieds-nr', 'mitgliedsnr', 'mitglied nr', 'nr', 'nummer', 'member number'],
  firstName: ['vorname', 'first name', 'firstname'],
  lastName: ['nachname', 'name', 'familienname', 'last name', 'lastname'],
  email: ['e-mail', 'email', 'mail', 'e-mail-adresse'],
  phone: ['telefon', 'tel', 'telefon privat', 'festnetz', 'phone'],
  mobile: ['handy', 'mobil', 'mobiltelefon', 'mobilnummer', 'handynummer', 'telefon mobil', 'mobile'],
  street: ['straße', 'strasse', 'str', 'straße und hausnummer', 'anschrift', 'adresse'],
  postalCode: ['plz', 'postleitzahl'],
  city: ['ort', 'wohnort', 'stadt'],
  guardianFirstName: ['vorname erziehungsberechtigte', 'erziehungsberechtigte person vorname'],
  guardianLastName: ['erziehungsberechtigte', 'erziehungsberechtigter', 'eltern', 'erziehungsberechtigte person nachname'],
  guardianPhone: ['telefon eltern', 'erziehungsberechtigte person telefon'],
  guardianEmail: ['e-mail eltern', 'erziehungsberechtigte person e-mail'],
  guardianStreet: ['straße eltern', 'strasse eltern', 'erziehungsberechtigte person straße'],
  guardianPostalCode: ['plz eltern', 'erziehungsberechtigte person plz'],
  guardianCity: ['ort eltern', 'erziehungsberechtigte person ort'],
  birthDate: ['geburtsdatum', 'geboren', 'geb.', 'geburtstag'],
  entryDate: ['eintritt', 'eintrittsdatum', 'mitglied seit', 'beitritt'],
  statusSince: ['status seit', 'aktiv seit'],
  consentDate: ['einwilligungen vom', 'einwilligung datum', 'datum einwilligung'],
  gender: ['geschlecht'],
  status: ['status', 'mitgliedsstatus'],
  model: ['mitgliedschaft', 'modell', 'beitragsart', 'beitragsgruppe'],
  ensembles: ['ensembles', 'ensemble', 'orchester', 'gruppe'],
};

export const GENDER_ALIASES: Record<string, string> = { w: 'female', weiblich: 'female', f: 'female', frau: 'female', m: 'male', männlich: 'male', maennlich: 'male', mann: 'male', d: 'diverse', divers: 'diverse' };
export const CONSENT_ALIASES: Record<string, string> = { ja: 'yes', j: 'yes', yes: 'yes', x: 'yes', '1': 'yes', wahr: 'yes', true: 'yes', nein: 'no', n: 'no', no: 'no', '0': 'no', falsch: 'no', false: 'no' };
