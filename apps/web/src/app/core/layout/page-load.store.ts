import { inject, Injectable, signal } from '@angular/core';
import type { NavigationError } from '@angular/router';

const MISSING_FILE = /dynamically imported module|importing a module script/i;

@Injectable({ providedIn: 'root' })
export class PageLoadStore {
  readonly failedUrl = signal<string | null>(null);
}

export function reportMissingPage({ error, url }: NavigationError): void {
  if (error instanceof Error && MISSING_FILE.test(error.message)) inject(PageLoadStore).failedUrl.set(url);
}
