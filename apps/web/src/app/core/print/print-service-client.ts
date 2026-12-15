import { Injectable, InjectionToken, inject } from '@angular/core';
import {
  PRINT_SERVICE_BASE,
  PRINT_SERVICE_CONTRACT,
  PRINT_SERVICE_ROUTES,
  printJobListSchema,
  printJobSchema,
  printServiceErrorSchema,
  printServiceStatusSchema,
  printServiceUpdateResultSchema,
  type PrintJob,
  type PrintJobRequestV2,
  type PrintServiceStatus,
} from '@vm-web/shared';
import type { z } from 'zod';

export const PRINT_SERVICE_TIMEOUT_MS = 1500;
export const PRINT_SERVICE_UPDATE_TIMEOUT_MS = 5 * 60_000;
const SEEN_KEY = 'vm-web.printService.seen';

export type PrintServiceState =
  | { kind: 'ready'; status: PrintServiceStatus }
  | { kind: 'incompatible'; reason: 'contract' | 'origin' }
  | { kind: 'offline' };

export type PrintServiceIssue = Exclude<PrintServiceState, { kind: 'ready' }>;

export class PrintServiceFailure extends Error {
  constructor(readonly code: string) {
    super(`print service: ${code}`);
    this.name = 'PrintServiceFailure';
  }
}

export interface PrintServiceClient {
  state(): Promise<PrintServiceState>;
  jobs(): Promise<PrintJob[]>;
  submitJob(request: PrintJobRequestV2): Promise<PrintJob>;
  cancel(jobId: string): Promise<PrintJob>;
  retry(jobId: string): Promise<PrintJob>;
  update(version: string): Promise<void>;
  seenBefore(): boolean;
}

export const PRINT_SERVICE = new InjectionToken<PrintServiceClient>('PRINT_SERVICE', {
  providedIn: 'root',
  factory: () => inject(HttpPrintServiceClient),
});

@Injectable({ providedIn: 'root' })
export class HttpPrintServiceClient implements PrintServiceClient {
  async state(): Promise<PrintServiceState> {
    let response: Response;
    try {
      response = await fetch(PRINT_SERVICE_BASE + PRINT_SERVICE_ROUTES.status, { signal: AbortSignal.timeout(PRINT_SERVICE_TIMEOUT_MS) });
    } catch {
      return { kind: 'offline' };
    }
    if (response.status === 403) return { kind: 'incompatible', reason: 'origin' };
    if (!response.ok) return { kind: 'offline' };
    const parsed = printServiceStatusSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) return { kind: 'offline' };
    this.markSeen();
    if (!parsed.data.contracts.includes(PRINT_SERVICE_CONTRACT)) return { kind: 'incompatible', reason: 'contract' };
    return { kind: 'ready', status: parsed.data };
  }

  seenBefore(): boolean {
    try {
      return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
      return false;
    }
  }

  private markSeen(): void {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      return;
    }
  }

  async jobs(): Promise<PrintJob[]> {
    return (await this.request(PRINT_SERVICE_ROUTES.jobs, { method: 'GET' }, printJobListSchema)).items;
  }

  submitJob(request: PrintJobRequestV2): Promise<PrintJob> {
    return this.request(PRINT_SERVICE_ROUTES.jobs, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) }, printJobSchema);
  }

  cancel(jobId: string): Promise<PrintJob> {
    return this.request(PRINT_SERVICE_ROUTES.cancel(jobId), { method: 'POST' }, printJobSchema);
  }

  retry(jobId: string): Promise<PrintJob> {
    return this.request(PRINT_SERVICE_ROUTES.retry(jobId), { method: 'POST' }, printJobSchema);
  }

  async update(version: string): Promise<void> {
    const init: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
      signal: AbortSignal.timeout(PRINT_SERVICE_UPDATE_TIMEOUT_MS),
    };
    try {
      await this.request(PRINT_SERVICE_ROUTES.update, init, printServiceUpdateResultSchema);
    } catch (error) {
      if (error instanceof PrintServiceFailure && error.code === 'job-not-found') throw new PrintServiceFailure('update-unavailable');
      throw error;
    }
  }

  private async request<S extends z.ZodType>(path: string, init: RequestInit, schema: S): Promise<z.output<S>> {
    let response: Response;
    try {
      response = await fetch(PRINT_SERVICE_BASE + path, init);
    } catch {
      throw new PrintServiceFailure('offline');
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const problem = printServiceErrorSchema.safeParse(body);
      throw new PrintServiceFailure(problem.success ? problem.data.code : 'internal-error');
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new PrintServiceFailure('internal-error');
    return parsed.data;
  }
}
