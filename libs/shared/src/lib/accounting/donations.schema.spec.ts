import { donationIssuer, donationProblems, donationSettingsSchema, EMPTY_DONATION_SETTINGS, noticeValidThrough, type DonationParty, type DonationSettings } from './donations.schema';

const issuer: DonationParty = { name: 'Musikverein Talheim e. V.', street: 'Am Bach 1', postalCode: '12345', city: 'Talheim' };
const complete: DonationSettings = {
  ...EMPTY_DONATION_SETTINGS,
  notice: 'exemption',
  noticeOn: '2024-02-29',
  taxOffice: 'Talheim',
  taxNumber: '12/345/67890',
  assessmentPeriod: '2020 bis 2022',
  purposes: 'Kunst und Kultur',
  signer: 'Alex Beispiel',
};

describe('donationProblems (BU-18)', () => {
  it('names everything that is missing', () => {
    expect(donationProblems(EMPTY_DONATION_SETTINGS, null, '2026-01-01')).toEqual(['issuer', 'notice', 'noticeOn', 'taxOffice', 'taxNumber', 'purposes', 'signer']);
    expect(donationProblems({ ...complete, assessmentPeriod: null }, issuer, '2026-01-01')).toEqual(['assessmentPeriod']);
    expect(donationProblems({ ...complete, assessmentPeriod: null, notice: 'statutes' }, issuer, '2026-01-01')).toEqual([]);
  });

  it('counts five years for the exemption and three for the statutes, to the day (§ 63 Abs. 5 AO)', () => {
    expect(noticeValidThrough({ notice: 'exemption', noticeOn: '2021-05-02' })).toBe('2026-05-02');
    expect(noticeValidThrough({ notice: 'statutes', noticeOn: '2021-05-02' })).toBe('2024-05-02');
    expect(noticeValidThrough({ notice: 'exemption', noticeOn: '2024-02-29' })).toBe('2029-02-28');
    expect(donationProblems(complete, issuer, '2029-02-28')).toEqual([]);
    expect(donationProblems(complete, issuer, '2029-03-01')).toEqual(['expired']);
  });

  it('prefers the legal name and address and accepts only a complete own one', () => {
    const own = { ...complete, issuer: { ...issuer, name: 'Anderer Name' } };
    expect(donationIssuer(own, issuer)).toEqual(issuer);
    expect(donationIssuer(own, null)?.name).toBe('Anderer Name');
    expect(donationIssuer({ ...own, issuer: { ...issuer, city: null } }, null)).toBeNull();
  });

  it('accepts one year or a range as assessment period', () => {
    const parse = (assessmentPeriod: string) => donationSettingsSchema.safeParse({ ...complete, assessmentPeriod }).success;
    expect(['2024', '2022 bis 2024', '2022-2024', '2022 – 2024'].map(parse)).toEqual([true, true, true, true]);
    expect(['24', '2022 und 2023', '2022 bis'].map(parse)).toEqual([false, false, false]);
  });
});
