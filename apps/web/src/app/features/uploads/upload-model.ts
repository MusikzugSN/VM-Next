import { UPLOAD_MAX_FILES, type UploadImageMode, type UploadSheetsMeta } from '@vm-web/shared';

import { takenByOthers } from '../../core/util/taken-values';

export const UPLOAD_MAX_FILE_BYTES = 50 * 1024 * 1024;

export type UploadFileProblem = 'not-pdf' | 'too-large';

export type ValueSource = 'manual' | 'default' | 'suggested' | null;

export interface UploadDefaults {
  scoreId: string | null;
  scoreTitle: string | null;
  voiceId: string | null;
}

export interface UploadItem {
  key: string;
  file: File;
  scoreId: string | null;
  scoreTitle: string | null;
  voiceId: string | null;
  scoreSource: ValueSource;
  voiceSource: ValueSource;
  problem: UploadFileProblem | null;
}

export function fileProblem(file: File): UploadFileProblem | null {
  const pdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!pdf) return 'not-pdf';
  if (file.size > UPLOAD_MAX_FILE_BYTES) return 'too-large';
  return null;
}

export function addFiles(
  current: readonly UploadItem[],
  files: readonly File[],
  defaults: UploadDefaults,
): UploadItem[] {
  const result = [...current];
  for (const file of files) {
    if (result.length >= UPLOAD_MAX_FILES) break;
    if (result.some((item) => item.file.name === file.name && item.file.size === file.size)) continue;
    result.push({
      key: `${file.name}-${file.size}-${file.lastModified}`,
      file,
      scoreId: defaults.scoreId,
      scoreTitle: defaults.scoreTitle,
      voiceId: defaults.voiceId,
      scoreSource: defaults.scoreId ? 'default' : null,
      voiceSource: defaults.voiceId ? 'default' : null,
      problem: fileProblem(file),
    });
  }
  return result;
}

export function replaceWithParts(
  items: readonly UploadItem[],
  key: string,
  parts: readonly { file: File; scoreId: string | null; scoreTitle: string | null; voiceId: string | null; from: number }[],
): UploadItem[] {
  return items.flatMap((item) =>
    item.key !== key
      ? [item]
      : parts.map((part) => ({
          key: `${key}#${part.from}`,
          file: part.file,
          scoreId: part.scoreId,
          scoreTitle: part.scoreTitle,
          voiceId: part.voiceId,
          scoreSource: part.scoreId ? ('manual' as const) : null,
          voiceSource: part.voiceId ? ('manual' as const) : null,
          problem: fileProblem(part.file),
        })),
  );
}

export function batches<T>(items: readonly T[], size = UPLOAD_MAX_FILES): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export function sendable(items: readonly UploadItem[]): UploadItem[] {
  return items.filter((item) => item.problem === null);
}

export function convertsOnUpload(item: UploadItem, canApprove: boolean, mode: UploadImageMode): boolean {
  return canApprove && mode !== 'original' && item.problem === null && !!item.scoreId && !!item.voiceId;
}

export function uploadMeta(items: readonly UploadItem[]): UploadSheetsMeta {
  return { items: items.map((item) => ({ fileName: item.file.name, scoreId: item.scoreId, voiceId: item.voiceId })) };
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function applyDefaults(items: readonly UploadItem[], defaults: UploadDefaults): UploadItem[] {
  return items.map((item) => ({ ...item, ...scoreFromDefault(item, defaults), ...voiceFromDefault(item, defaults) }));
}

function scoreFromDefault(item: UploadItem, { scoreId, scoreTitle }: UploadDefaults): Partial<UploadItem> {
  if (item.scoreSource === 'manual') return {};
  if (scoreId) return { scoreId, scoreTitle, scoreSource: 'default' };
  return item.scoreSource === 'default' ? { scoreId: null, scoreTitle: null, scoreSource: null } : {};
}

function voiceFromDefault(item: UploadItem, { voiceId }: UploadDefaults): Partial<UploadItem> {
  if (item.voiceSource === 'manual') return {};
  if (voiceId) return { voiceId, voiceSource: 'default' };
  return item.voiceSource === 'default' ? { voiceId: null, voiceSource: null } : {};
}

export function suggestScores(items: readonly UploadItem[], byFileName: ReadonlyMap<string, { id: string; title: string } | null>): UploadItem[] {
  return items.map((item) => {
    const score = byFileName.get(item.file.name);
    return score && item.scoreSource === null ? { ...item, scoreId: score.id, scoreTitle: score.title, scoreSource: 'suggested' } : item;
  });
}

export function suggestVoices(items: readonly UploadItem[], byFileName: ReadonlyMap<string, { id: string } | null>): UploadItem[] {
  return items.map((item) => {
    const voice = byFileName.get(item.file.name);
    return voice && item.voiceSource === null ? { ...item, voiceId: voice.id, voiceSource: 'suggested' } : item;
  });
}

export function fileNamesWithout(items: readonly UploadItem[], source: 'scoreSource' | 'voiceSource'): string[] {
  return [...new Set(sendable(items).filter((item) => item[source] === null).map((item) => item.file.name))];
}

export type VoiceAssignment = Pick<UploadDefaults, 'scoreId' | 'voiceId'>;

export function replacesSheet(item: VoiceAssignment, occupied: readonly { scoreId: string; voiceId: string }[]): boolean {
  return occupied.some(({ scoreId, voiceId }) => scoreId === item.scoreId && voiceId === item.voiceId);
}

export function takenVoices<T extends VoiceAssignment>(assignments: readonly T[], self: T): ReadonlySet<string> {
  return takenByOthers(
    assignments,
    self,
    ({ voiceId }) => voiceId,
    ({ scoreId }) => scoreId !== null && scoreId === self.scoreId,
  );
}
