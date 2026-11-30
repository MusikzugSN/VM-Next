export const DOCUMENT_TEXTS = {
  page: (page: number, total: number) => `Seite ${page} von ${total}`,
  asOf: (date: string) => `Stand ${date}`,
} as const;
