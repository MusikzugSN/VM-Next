import { createHash } from 'node:crypto';

export interface ChainEntry {
  chainIndex: number;
  number: string;
  kind: string;
  accountId: string;
  counterAccountId: string | null;
  bookedOn: string;
  amountCents: number;
  text: string;
  contact: string | null;
  reversesId: string | null;
  postedByName: string | null;
  postedAt: Date;
  splits: readonly { amountCents: number; categoryId: string | null; sphere: string | null; vatRate: number; areaId: string | null; projectId: string | null }[];
  receiptHashes: readonly string[];
}

export function chainHash(previousHash: string, entry: ChainEntry): string {
  const content = [
    previousHash,
    entry.chainIndex,
    entry.number,
    entry.kind,
    entry.accountId,
    entry.counterAccountId,
    entry.bookedOn,
    entry.amountCents,
    entry.text,
    entry.contact,
    entry.reversesId,
    entry.postedByName,
    entry.postedAt.toISOString(),
    entry.splits.map((split) => [split.amountCents, split.categoryId, split.sphere, split.vatRate, split.areaId, split.projectId]),
    [...entry.receiptHashes].sort(),
  ];
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

export interface ChainResult {
  length: number;
  intact: boolean;
  brokenAt: string | null;
}

export function verifyChain(entries: readonly (ChainEntry & { chainHash: string })[], expected: { chainLength: number; chainHash: string }): ChainResult {
  let previous = '';
  for (const [index, entry] of entries.entries()) {
    if (entry.chainIndex !== index + 1 || chainHash(previous, entry) !== entry.chainHash) return { length: entries.length, intact: false, brokenAt: entry.number };
    previous = entry.chainHash;
  }
  return { length: entries.length, intact: entries.length === expected.chainLength && previous === expected.chainHash, brokenAt: null };
}
