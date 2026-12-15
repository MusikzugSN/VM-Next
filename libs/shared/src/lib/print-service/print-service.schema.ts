import * as z from 'zod';
import { printTokenSchema } from '../print/print-job.schema';

export const PRINT_SERVICE_PORT = 17631;
export const PRINT_SERVICE_BASE = `http://127.0.0.1:${PRINT_SERVICE_PORT}/v1`;
export const PRINT_SERVICE_CONTRACT = 2;
export const PRINT_SERVICE_CONTRACTS_SUPPORTED = [1, 2] as const;

export const PRINT_SERVICE_ROUTES = {
  status: '/status',
  jobs: '/jobs',
  cancel: (jobId: string) => `/jobs/${encodeURIComponent(jobId)}/cancel`,
  retry: (jobId: string) => `/jobs/${encodeURIComponent(jobId)}/retry`,
  update: '/update',
} as const;

export const PRINT_SERVICE_RELEASES = 'https://github.com/MusikzugSN/VM-Next/releases';

const RELEASE_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

export function isReleaseVersion(version: string): boolean {
  return RELEASE_VERSION.test(version) && version !== '0.0.0';
}

export function compareVersions(a: string, b: string): number {
  const pa = RELEASE_VERSION.exec(a);
  const pb = RELEASE_VERSION.exec(b);
  if (!pa || !pb) throw new Error(`Keine Release-Version: ${pa ? b : a}`);
  for (let i = 1; i <= 3; i++) {
    const diff = Number(pa[i]) - Number(pb[i]);
    if (diff !== 0) return diff;
  }
  return 0;
}

export const printerSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  isDefault: z.boolean(),
});
export type Printer = z.infer<typeof printerSchema>;

export const printServiceStatusSchema = z.object({
  version: z.string(),
  contracts: z.array(z.number().int()),
  printers: z.array(printerSchema),
});
export type PrintServiceStatus = z.infer<typeof printServiceStatusSchema>;

export const printJobStatusSchema = z.enum(['waiting', 'printing', 'done', 'failed', 'cancelled']);
export type PrintJobStatus = z.infer<typeof printJobStatusSchema>;

export const printJobSourceSchema = z.object({
  kind: z.enum(['score', 'folder', 'event', 'selection']),
  title: z.string().min(1).max(200),
  voices: z.array(z.string().max(100)).max(20),
});
export type PrintJobSource = z.infer<typeof printJobSourceSchema>;

export const PRINT_JOB_FILE_FIELD = 'file';
export const PRINT_JOB_META_FIELD = 'meta';
export const printJobMetaV1Schema = z.object({
  contract: z.literal(1),
  source: printJobSourceSchema,
  printerId: z.string().min(1).nullable(),
  pages: z.number().int().min(1),
  duplex: z.boolean(),
  copies: z.number().int().min(1).max(50).default(1),
});
export type PrintJobMetaV1 = z.infer<typeof printJobMetaV1Schema>;

export const printJobRequestV2Schema = z.object({
  contract: z.literal(2),
  token: printTokenSchema,
  source: printJobSourceSchema,
  printerId: z.string().min(1).nullable(),
  documents: z
    .array(
      z.object({
        index: z.number().int().min(0),
        title: z.string().min(1).max(300),
        pages: z.number().int().min(1),
        copies: z.number().int().min(1).max(50).default(1),
      }),
    )
    .min(1)
    .max(500),
});
export type PrintJobRequestV2 = z.infer<typeof printJobRequestV2Schema>;

export const printJobPartsSchema = z.object({
  total: z.number().int(),
  done: z.number().int(),
  failed: z.number().int(),
});
export type PrintJobParts = z.infer<typeof printJobPartsSchema>;

export const printJobSchema = z.object({
  id: z.string().min(1),
  source: printJobSourceSchema,
  printer: z.object({ id: z.string(), name: z.string() }),
  pages: z.number().int(),
  status: printJobStatusSchema,
  printedPages: z.number().int().nullable(),
  error: z.string().nullable(),
  parts: printJobPartsSchema.optional(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type PrintJob = z.infer<typeof printJobSchema>;

export const printJobListSchema = z.object({ items: z.array(printJobSchema) });
export type PrintJobList = z.infer<typeof printJobListSchema>;

export const printServiceUpdateRequestSchema = z.object({
  version: z.string().refine(isReleaseVersion, 'Release-Version X.Y.Z erwartet'),
});
export type PrintServiceUpdateRequest = z.infer<typeof printServiceUpdateRequestSchema>;

export const printServiceUpdateResultSchema = z.object({
  version: z.string(),
});
export type PrintServiceUpdateResult = z.infer<typeof printServiceUpdateResultSchema>;

export const printServiceErrorSchema = z.object({
  code: z.enum([
    'origin-not-allowed',
    'contract-unsupported',
    'invalid-job',
    'printer-not-found',
    'job-not-found',
    'download-failed',
    'download-too-large',
    'internal-error',
    'update-unsupported',
    'update-invalid-version',
    'update-running',
    'update-failed',
  ]),
  message: z.string(),
});
export type PrintServiceError = z.infer<typeof printServiceErrorSchema>;
