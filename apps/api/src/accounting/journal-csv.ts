import { euroInput, vatCents } from '@vm-web/shared';
import { CSV_BOM, csvCell, csvLine } from '../common/files/csv';
import { germanDate } from '../members-core/documents/text-layout';
import { ACCOUNTING_TEXTS as T } from './accounting-texts';
import type { EntryListRow, SplitRow } from './entries.repository';

const money = (cents: number): string => euroInput(cents).replace('−', '-').replace(/\./g, '');

export function journalCsv(entries: readonly EntryListRow[], splits: ReadonlyMap<string, readonly SplitRow[]>, receipts: ReadonlyMap<string, readonly string[]>): string {
  const lines = entries.flatMap((entry) => {
    const parts: (SplitRow | null)[] = [...(splits.get(entry.id) ?? [])];
    if (!parts.length) parts.push(null);
    return parts.map((split) => {
      const amount = split?.amountCents ?? entry.amountCents;
      return (
        [
          csvCell(entry.number),
          germanDate(entry.bookedOn),
          csvCell(entry.accountName),
          csvCell(entry.counterName),
          csvCell(entry.text),
          csvCell(entry.contact),
          money(amount),
          csvCell(split?.category),
          split?.sphere ? T.spheres[split.sphere] : '',
          split ? String(split.vatRate) : '',
          split ? money(vatCents(amount, split.vatRate)) : '',
          csvCell(split?.area),
          csvCell(split?.project),
          csvCell(entry.reversesNumber),
          csvCell((receipts.get(entry.id) ?? []).join(', ')),
        ].join(';') + '\r\n'
      );
    });
  });
  return CSV_BOM + csvLine(T.journal) + lines.join('');
}
