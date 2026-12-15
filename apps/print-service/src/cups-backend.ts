import { execFile } from 'node:child_process';

import type { Printer } from '@vm-web/shared';

import type { BackendJobState, BackendPrintOptions, PrinterBackend } from './printer-backend';

export type Run = (command: string, args: readonly string[]) => Promise<string>;

export const runCommand: Run = (command, args) =>
  new Promise((resolve, reject) => {
    execFile(command, [...args], { env: { ...process.env, LANG: 'C', LC_ALL: 'C' }, timeout: 15_000 }, (error, stdout, stderr) => {
      if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') reject(new Error(`„${command}“ nicht gefunden – ist CUPS installiert?`));
      else if (error) reject(new Error(stderr.trim() || error.message));
      else resolve(stdout);
    });
  });

export function parseQueues(output: string): string[] {
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function parseDefault(output: string): string | null {
  const match = /system default destination:\s*(\S+)/.exec(output);
  return match ? match[1] : null;
}

export function parseInfo(output: string, queue: string): string {
  const match = /printer-info=(?:'([^']*)'|"([^"]*)"|(\S+))/.exec(output);
  const info = match?.[1] ?? match?.[2] ?? match?.[3];
  return info?.trim() || queue.replace(/_/g, ' ');
}

export function parseRequestId(output: string): string | null {
  return /request id is (\S+)/.exec(output)?.[1] ?? null;
}

export function listsJob(output: string, backendId: string): boolean {
  return output.split('\n').some((line) => !/^\s/.test(line) && line.trim().split(/\s+/)[0] === backendId);
}

export function statusMessage(output: string, backendId: string): string {
  const lines = output.split('\n');
  const start = lines.findIndex((line) => !/^\s/.test(line) && line.trim().split(/\s+/)[0] === backendId);
  if (start < 0) return '';
  for (const line of lines.slice(start + 1)) {
    if (!/^\s/.test(line)) break;
    const match = /^\s+Status:\s*(.*)$/.exec(line);
    if (match) return match[1].trim();
  }
  return '';
}

export function isPrinting(output: string, backendId: string): boolean {
  return new RegExp(`now printing ${backendId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(output);
}

export class CupsBackend implements PrinterBackend {
  constructor(private readonly run: Run = runCommand) {}

  async listPrinters(): Promise<Printer[]> {
    const [queues, defaultOutput] = await Promise.all([this.run('lpstat', ['-e']).then(parseQueues), this.run('lpstat', ['-d']).catch(() => '')]);
    const defaultQueue = parseDefault(defaultOutput);
    return Promise.all(
      queues.map(async (queue) => {
        const options = await this.run('lpoptions', ['-p', queue]).catch(() => '');
        return { id: queue, name: parseInfo(options, queue), isDefault: queue === defaultQueue };
      }),
    );
  }

  async submit(file: string, options: BackendPrintOptions): Promise<{ backendId: string; printerId: string }> {
    const printerId = options.printerId ?? parseDefault(await this.run('lpstat', ['-d']).catch(() => ''));
    if (!printerId) throw new Error('Kein Standarddrucker eingerichtet.');
    const output = await this.run('lp', [
      '-d',
      printerId,
      '-n',
      String(options.copies),
      ...(options.copies > 1 ? ['-o', 'collate=true'] : []),
      '-t',
      options.title,
      '-o',
      `sides=${options.sides}`,
      '-o',
      `media=${options.media}`,
      file,
    ]);
    const backendId = parseRequestId(output);
    if (!backendId) throw new Error(`Unerwartete Antwort von lp: ${output.trim()}`);
    return { backendId, printerId };
  }

  async state(backendId: string, printerId: string): Promise<BackendJobState> {
    const open = await this.run('lpstat', ['-W', 'not-completed', '-o', printerId]);
    if (listsJob(open, backendId)) {
      const printer = await this.run('lpstat', ['-p', printerId]).catch(() => '');
      return { status: isPrinting(printer, backendId) ? 'printing' : 'waiting', printedPages: null, error: null };
    }
    const done = await this.run('lpstat', ['-W', 'completed', '-l', '-o', printerId]);
    if (listsJob(done, backendId)) {
      const message = statusMessage(done, backendId);
      return message ? { status: 'failed', printedPages: null, error: message } : { status: 'done', printedPages: null, error: null };
    }
    return { status: 'failed', printedPages: null, error: 'Der Auftrag ist im Drucksystem nicht mehr vorhanden.' };
  }

  async cancel(backendId: string): Promise<void> {
    await this.run('cancel', [backendId]);
  }
}
