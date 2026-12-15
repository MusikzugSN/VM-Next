import type { Printer, PrintJobStatus, PrintMedia, PrintSides } from '@vm-web/shared';

export interface BackendJobState {
  status: Exclude<PrintJobStatus, 'cancelled'>;
  printedPages: number | null;
  error: string | null;
}

export interface BackendPrintOptions {
  printerId: string | null;
  sides: PrintSides;
  media: PrintMedia;
  copies: number;
  title: string;
}

export interface PrinterBackend {
  listPrinters(): Promise<Printer[]>;
  submit(file: string, options: BackendPrintOptions): Promise<{ backendId: string; printerId: string }>;
  state(backendId: string, printerId: string): Promise<BackendJobState>;
  cancel(backendId: string): Promise<void>;
}
