import { MAX_LINEUP_COPIES, type SetLineupBody } from '@vm-web/shared';

export type LineupDraft = ReadonlyMap<string, number>;

export function clampCopies(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_LINEUP_COPIES, Math.max(1, Math.round(value)));
}

export function toggleVoices(draft: LineupDraft, voiceIds: readonly string[], on: boolean): LineupDraft {
  const next = new Map(draft);
  for (const id of voiceIds) {
    if (!on) next.delete(id);
    else if (!next.has(id)) next.set(id, 1);
  }
  return next;
}

export function sameLineup(a: LineupDraft, b: LineupDraft): boolean {
  return a.size === b.size && [...a].every(([id, copies]) => b.get(id) === copies);
}

export function lineupBody(draft: LineupDraft, voiceOrder: readonly string[]): SetLineupBody {
  const known = new Set(voiceOrder);
  const ordered = [...voiceOrder.filter((id) => draft.has(id)), ...[...draft.keys()].filter((id) => !known.has(id))];
  return { voices: ordered.map((voiceId) => ({ voiceId, copies: draft.get(voiceId) as number })) };
}

export function totalCopies(draft: LineupDraft): number {
  return [...draft.values()].reduce((sum, n) => sum + n, 0);
}
