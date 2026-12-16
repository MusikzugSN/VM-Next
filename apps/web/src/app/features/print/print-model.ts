import {
  copiesParam,
  type PrintJob,
  type PrintJobPiece,
  type PrintJobResponse,
  type PrintLayout,
  type PrintJobStatus,
  type PrintMode,
  type PrintPlanResponse,
  type PrintVoiceSet,
  type SubstituteMode,
} from '@vm-web/shared';

import type { ApiQuery } from '../../core/api/api-client';
import type { PrintRequest } from '../../core/actions/pending-features';

export interface PrintOptions {
  mode: 'all' | 'selection';
  scoreIds: readonly string[];
  voiceIds: readonly string[];
  substitutes: SubstituteMode;
  layout: PrintLayout;
  voiceSet: PrintVoiceSet;
  ensembleId?: string | null;
  copies?: ReadonlyMap<string, number>;
}

export interface PrintQueue {
  kind: 'browser' | 'device';
  job: PrintJobResponse;
  done: ReadonlySet<number>;
  files: ReadonlyMap<number, Blob>;
}

export function pieceTitle(piece: Pick<PrintJobPiece, 'number' | 'title' | 'voice'>): string {
  return [piece.number, piece.title, piece.voice.name].filter(Boolean).join(' – ');
}

export function printQuery(request: PrintRequest, options: PrintOptions): ApiQuery {
  const voices: ApiQuery =
    options.voiceSet === 'lineup'
      ? {
          voiceSet: 'lineup',
          ensembleId: options.ensembleId ?? undefined,
          copies: [...(options.copies ?? new Map<string, number>())].map(([voiceId, copies]) => copiesParam(voiceId, copies)),
        }
      : { voiceId: [...options.voiceIds] };
  const base: ApiQuery = { ...voices, substitutes: options.substitutes, layout: options.layout };
  if (request.scope === 'selection') {
    return { ...base, scope: 'selection', scoreIds: [...(request.scoreIds ?? [])], folderId: request.folderId, eventId: request.eventId };
  }
  const context = request.scope === 'folder' ? { folderId: request.id } : request.scope === 'event' ? { eventId: request.id } : { scoreId: request.id };
  if (request.scope !== 'score' && options.mode === 'selection') {
    return { ...base, ...context, scope: 'selection', scoreIds: [...options.scoreIds] };
  }
  return { ...base, ...context, scope: request.scope };
}

export function planScores(plan: PrintPlanResponse): { scoreId: string; number: string | null; title: string }[] {
  const seen = new Set<string>();
  const result: { scoreId: string; number: string | null; title: string }[] = [];
  for (const doc of plan.documents) {
    if (seen.has(doc.scoreId)) continue;
    seen.add(doc.scoreId);
    result.push({ scoreId: doc.scoreId, number: doc.number, title: doc.title });
  }
  return result;
}

export function sheetsLabel(sheets: number, mode: PrintMode): { key: string; params: { sheets: number } } {
  if (mode === 'simplex') return { key: sheets === 1 ? 'print.sheets.single' : 'print.sheets.simplex', params: { sheets } };
  return { key: sheets === 1 ? 'print.sheets.duplexOne' : 'print.sheets.duplex', params: { sheets } };
}

export function statusChanges(before: readonly PrintJob[], after: readonly PrintJob[]): { job: PrintJob; status: PrintJobStatus }[] {
  const previous = new Map(before.map((job) => [job.id, job.status]));
  return after.filter((job) => previous.has(job.id) && previous.get(job.id) !== job.status).map((job) => ({ job, status: job.status }));
}

export type PrintAction = 'browser' | 'service' | 'fallback' | 'device';
export type ServiceAvailability = 'ready' | 'unavailable' | 'checking' | 'unknown';

export function chooseRoute(input: { route: PrintPlanResponse['route']; desktop: boolean; service: ServiceAvailability; browserChosen: boolean }): PrintAction | null {
  if (!input.desktop) return 'device';
  if (input.browserChosen) return 'browser';
  if (input.service === 'ready') return 'service';
  if (input.service === 'checking') return null;
  return input.route === 'browser' ? 'browser' : 'fallback';
}

export const isRunning = (status: PrintJobStatus) => status === 'waiting' || status === 'printing';
export const canRetry = (status: PrintJobStatus) => status === 'failed' || status === 'done' || status === 'cancelled';
