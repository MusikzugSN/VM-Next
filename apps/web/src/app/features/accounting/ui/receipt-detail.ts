import { formatEuro, type Receipt } from '@vm-web/shared';

const germanDate = (iso: string): string => iso.slice(0, 10).split('-').reverse().join('.');

export function receiptDetail(receipt: Pick<Receipt, 'issuer' | 'issuedOn' | 'uploadedAt' | 'amountCents'>): string {
  const parts = [receipt.issuer, germanDate(receipt.issuedOn ?? receipt.uploadedAt), receipt.amountCents === null ? null : formatEuro(receipt.amountCents)];
  return parts.filter(Boolean).join(' · ');
}

export function entryDetail(entry: { number: string | null; bookedOn: string; amountCents: number }): string {
  return [entry.number, germanDate(entry.bookedOn), formatEuro(entry.amountCents)].filter(Boolean).join(' · ');
}
