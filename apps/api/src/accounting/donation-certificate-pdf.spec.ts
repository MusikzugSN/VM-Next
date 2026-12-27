import { AMOUNT_MAX_CENTS, DONATION_CITY_MAX, DONATION_NAME_MAX, DONATION_PURPOSES_MAX, DONATION_SIGNER_MAX, DONATION_STREET_MAX, DONATION_TAX_OFFICE_MAX, EMPTY_DONATION_SETTINGS, type DonationSettings } from '@vm-web/shared';
import { PDFDocument } from 'pdf-lib';
import { pdfText } from '../testing/pdf-text';
import { donationCertificatePdf, unprintableErrors, type DonationCertificateInput } from './donation-certificate-pdf';

const settings: DonationSettings = {
  ...EMPTY_DONATION_SETTINGS,
  notice: 'exemption',
  noticeOn: '2024-03-05',
  taxOffice: 'Talheim',
  taxNumber: '12/345/67890',
  assessmentPeriod: '2020 bis 2022',
  purposes: 'Kunst und Kultur',
  signer: 'Alex Beispiel',
  signerRole: 'Kassierer:in',
};
const input: DonationCertificateInput = {
  settings,
  issuer: { name: 'Musikverein Talheim e. V.', street: 'Am Bach 1', postalCode: '12345', city: 'Talheim' },
  donor: { name: 'Mia Muster', street: 'Hauptstraße 5', postalCode: '12345', city: 'Talheim' },
  amountCents: 6150,
  donatedOn: '2026-05-04',
  issuedOn: '2026-05-10',
  number: 'JK-2026-0007',
};

describe('donationCertificatePdf (BU-18)', () => {
  it('follows the wording of the official form for an exemption notice', async () => {
    const text = await pdfText(await donationCertificatePdf(input));
    for (const part of [
      'Bestätigung über Geldzuwendungen/Mitgliedsbeitrag',
      'Mia Muster Hauptstraße 5 12345 Talheim',
      '61,50 €',
      'X einundsechzig Euro und fünfzig Cent X',
      '04.05.2026',
      'Es handelt sich um den Verzicht auf Erstattung von Aufwendungen',
      'Wir sind wegen Förderung (Kunst und Kultur) nach dem Freistellungsbescheid bzw. nach der Anlage zum Körperschaftsteuerbescheid des Finanzamtes Talheim, StNr. 12/345/67890, vom 05.03.2024 für den letzten Veranlagungszeitraum 2020 bis 2022',
      'Es wird bestätigt, dass die Zuwendung nur zur Förderung (Kunst und Kultur) verwendet wird.',
      'Es wird bestätigt, dass es sich nicht um einen Mitgliedsbeitrag handelt',
      'Talheim, 10.05.2026',
      'Alex Beispiel, Kassierer:in',
      'haftet für die entgangene Steuer',
      'länger als 5 Jahre bzw.',
    ])
      expect(text).toContain(part);
    expect(text).not.toContain('gesondert festgestellt');
  });

  it('uses the paragraph for § 60a AO and leaves out the sentence on fees', async () => {
    const text = await pdfText(await donationCertificatePdf({ ...input, settings: { ...settings, notice: 'statutes', assessmentPeriod: null, feesExcluded: false } }));
    expect(text).toContain('mit Bescheid vom 05.03.2024 nach § 60a AO gesondert festgestellt. Wir fördern nach unserer Satzung (Kunst und Kultur).');
    expect(text).not.toContain('Wir sind wegen Förderung');
    expect(text).not.toContain('Mitgliedsbeiträge steuerlich nicht abziehbar');
  });

  it('stays on one page with the longest values', async () => {
    const wide = (length: number) => 'Wm '.repeat(length).slice(0, length - 1) + 'W';
    const party = { name: wide(DONATION_NAME_MAX), street: wide(DONATION_STREET_MAX), postalCode: wide(16), city: wide(DONATION_CITY_MAX) };
    const long = { ...settings, taxOffice: wide(DONATION_TAX_OFFICE_MAX), taxNumber: wide(30), purposes: wide(DONATION_PURPOSES_MAX), signer: wide(DONATION_SIGNER_MAX), signerRole: wide(DONATION_SIGNER_MAX) };
    const bytes = await donationCertificatePdf({ ...input, settings: long, issuer: party, donor: party, amountCents: 20 * AMOUNT_MAX_CENTS });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it('names values that the font cannot print', async () => {
    expect(await unprintableErrors('/body/donor', { name: 'Zoë Müller-Ångström', street: null })).toEqual([]);
    expect(await unprintableErrors('/body/donor', { name: 'Paweł Przykład', city: 'Łódź' })).toEqual([
      { path: '/body/donor/name', code: 'unprintable' },
      { path: '/body/donor/city', code: 'unprintable' },
    ]);
  });
});
