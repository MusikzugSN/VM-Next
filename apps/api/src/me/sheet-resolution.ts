import type { MemberSheet, SheetAvailability, SubstituteMode, VoiceRef } from '@vm-web/shared';

export interface SheetRow {
  sheetId: string;
  voiceId: string;
  pageCount: number;
}

export interface VoiceSelection {
  active: readonly VoiceRef[];
  substitutesOf: ReadonlyMap<string, readonly VoiceRef[]>;
}

export interface ResolvedSheets {
  availability: SheetAvailability;
  sheets: MemberSheet[];
  missingVoices: VoiceRef[];
}

export function relevantVoiceIds(selection: VoiceSelection): string[] {
  const ids = new Set(selection.active.map((v) => v.id));
  for (const subs of selection.substitutesOf.values()) subs.forEach((v) => ids.add(v.id));
  return [...ids];
}

export function resolveSheets(selection: VoiceSelection, sheetsOfScore: readonly SheetRow[]): ResolvedSheets {
  const byVoice = new Map(sheetsOfScore.map((s) => [s.voiceId, s]));
  const activeIds = new Set(selection.active.map((v) => v.id));
  const own: MemberSheet[] = [];
  const substitutes: MemberSheet[] = [];
  const missingVoices: VoiceRef[] = [];
  const used = new Set<string>();

  for (const voice of selection.active) {
    const sheet = byVoice.get(voice.id);
    if (sheet) {
      own.push({ sheetId: sheet.sheetId, voice, pageCount: sheet.pageCount, kind: 'own', substituteFor: null });
      used.add(sheet.sheetId);
    } else {
      missingVoices.push(voice);
    }
  }

  for (const voice of selection.active) {
    for (const sub of selection.substitutesOf.get(voice.id) ?? []) {
      const sheet = byVoice.get(sub.id);
      if (!sheet || activeIds.has(sub.id) || used.has(sheet.sheetId)) continue;
      substitutes.push({ sheetId: sheet.sheetId, voice: sub, pageCount: sheet.pageCount, kind: 'substitute', substituteFor: voice });
      used.add(sheet.sheetId);
    }
  }

  const availability: SheetAvailability = own.length ? 'available' : substitutes.length ? 'substitute-only' : 'missing';
  return { availability, sheets: [...own, ...substitutes], missingVoices };
}

export function sheetsForOutput(resolved: ResolvedSheets, mode: SubstituteMode): MemberSheet[] {
  const own = resolved.sheets.filter((s) => s.kind === 'own');
  if (mode === 'none') return own;
  if (mode === 'all') return resolved.sheets;
  const fallback: MemberSheet[] = [];
  for (const voice of resolved.missingVoices) {
    const first = resolved.sheets.find((s) => s.kind === 'substitute' && s.substituteFor?.id === voice.id);
    if (first && !fallback.includes(first)) fallback.push(first);
  }
  return [...own, ...fallback];
}

export function voicesWithoutOutput(selection: VoiceSelection, resolved: ResolvedSheets, output: readonly MemberSheet[]): VoiceRef[] {
  const substitutes = new Set(output.filter((s) => s.kind === 'substitute').map((s) => s.voice.id));
  return resolved.missingVoices.filter((voice) => !(selection.substitutesOf.get(voice.id) ?? []).some((sub) => substitutes.has(sub.id)));
}

export function defaultPageCount(resolved: ResolvedSheets): number {
  return sheetsForOutput(resolved, 'fallback').reduce((sum, s) => sum + s.pageCount, 0);
}

export interface LineupSlot {
  voice: VoiceRef;
  copies: number;
}

export interface LineupSheets {
  sheets: { sheet: MemberSheet; copies: number }[];
  missingVoices: VoiceRef[];
}

export function resolveLineupSheets(
  lineup: readonly LineupSlot[],
  substitutesOf: ReadonlyMap<string, readonly VoiceRef[]>,
  sheetsOfScore: readonly SheetRow[],
  mode: SubstituteMode,
): LineupSheets {
  const byVoice = new Map(sheetsOfScore.map((s) => [s.voiceId, s]));
  const result: LineupSheets = { sheets: [], missingVoices: [] };
  for (const { voice, copies } of lineup) {
    if (copies < 1) continue;
    const own = byVoice.get(voice.id);
    if (own) {
      result.sheets.push({
        sheet: {
          sheetId: own.sheetId,
          voice,
          pageCount: own.pageCount,
          kind: 'own',
          substituteFor: null,
        },
        copies,
      });
      continue;
    }
    const sub = mode === 'none' ? undefined : (substitutesOf.get(voice.id) ?? []).find((v) => byVoice.has(v.id));
    const subSheet = sub && byVoice.get(sub.id);
    if (sub && subSheet) {
      result.sheets.push({
        sheet: {
          sheetId: subSheet.sheetId,
          voice: sub,
          pageCount: subSheet.pageCount,
          kind: 'substitute',
          substituteFor: voice,
        },
        copies,
      });
    } else {
      result.missingVoices.push(voice);
    }
  }
  return result;
}
