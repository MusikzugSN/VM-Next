import type { EntryListRow, SplitRow } from './entries.repository';
import { journalCsv } from './journal-csv';

const entry: EntryListRow = {
  id: 'e1', kind: 'booking', status: 'posted', number: 'JK-2026-0001', bookedOn: '2026-12-03', text: '=SUMME(A1); "böse"', contact: null, amountCents: -123456,
  accountId: 'a', accountName: 'Jugendkasse', counterId: null, counterName: null, reversesNumber: null, receiptCount: 1,
};
const split: SplitRow = { entryId: 'e1', amountCents: -123456, category: 'Noten', sphere: 'purpose', vatRate: 7, area: null, project: 'Konzert' };

describe('journalCsv', () => {
  it('writes German amounts and disarms formulas in texts', () => {
    const [head, line] = journalCsv([entry], new Map([['e1', [split]]]), new Map([['e1', ['a.pdf', 'b.pdf']]])).split('\r\n');
    expect(head.startsWith('\uFEFFNummer;Datum;Konto')).toBe(true);
    expect(line).toBe(`JK-2026-0001;03.12.2026;Jugendkasse;;"'=SUMME(A1); ""böse""";;-1234,56;Noten;Zweckbetrieb;7;-80,77;;Konzert;;a.pdf, b.pdf`);
  });

  it('writes one line for an entry without splits', () => {
    expect(journalCsv([{ ...entry, text: 'Umbuchung' }], new Map(), new Map()).split('\r\n')[1]).toBe('JK-2026-0001;03.12.2026;Jugendkasse;;Umbuchung;;-1234,56;;;;;;;;');
  });
});
