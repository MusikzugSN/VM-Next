import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslocoScope, TranslocoTestingModule } from '@jsverse/transloco';
import { AUDIT_TEXT_KEYS } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { ViewportService } from '../../../core/layout/viewport';
import { AuditLog } from './audit-log';

const base = { at: '2027-03-01T10:00:00.000Z', user: { id: 'u1', name: 'Oskar' }, member: { id: '0190a000-0000-7000-8000-000000000001', name: 'Bert Daten' }, field: null, oldValue: null, newValue: null, validFrom: null, reads: null };
const items = [
  { ...base, id: '1', kind: 'change', block: 'status', field: 'status.status', oldValue: 'passive', newValue: 'exited', validFrom: '2027-04-01' },
  { ...base, id: '2', kind: 'change', block: 'exit', field: 'exit.reason', newValue: 'relocation' },
  { ...base, id: '3', kind: 'change', block: 'offices', field: 'office.Vorsitz.validTo', oldValue: '2027-01-31' },
  { ...base, id: '4', kind: 'read', block: 'status', reads: { count: 7, blocks: ['master-data', 'status', 'honors', 'offices'], from: '2027-03-01T09:58:00.000Z', to: '2027-03-01T10:00:00.000Z' } },
];
const labels = { statuses: { passive: 'Passiv', exited: 'Ausgetreten' }, exitReasons: { relocation: 'Umzug' }, models: {}, honors: {}, qualifications: {}, consents: {} };

describe('AuditLog (V-25)', () => {
  const requests: Record<string, unknown>[] = [];
  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim();

  async function render(mobile = false) {
    requests.length = 0;
    TestBed.configureTestingModule({
      imports: [AuditLog, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: false })],
      providers: [
        provideRouter([]),
        provideTranslocoScope('members'),
        { provide: ViewportService, useValue: { isMobile: signal(mobile) } },
        {
          provide: ApiClient,
          useValue: {
            get: (url: string, _: unknown, query: Record<string, unknown>) => {
              if (url.endsWith('/filter-options')) return of({ users: [], retentionMonths: 24 });
              requests.push(query);
              return of({ items, nextCursor: null, labels });
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AuditLog);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('has a text for everything the API records', () => {
    for (const group of ['blocks', 'fields', 'subjects', 'words'] as const) expect(Object.keys(members.audit.texts[group]).sort()).toEqual([...AUDIT_TEXT_KEYS[group]].sort());
  });

  it('describes changes in words with German dates', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('tbody tr td:last-child')].slice(0, 3).map(text)).toEqual([
      'Status · Neuer Status: Passiv → Ausgetreten, ab 01.04.2027',
      'Austritt · Grund: Umzug',
      'Ämter · Vorsitz · Bis: 31.01.2027 → entfernt',
    ]);
  });

  it('summarises reads and lists all areas on demand', async () => {
    const { el, fixture } = await render();
    const button = el.querySelector<HTMLButtonElement>('tbody button[aria-expanded]');
    expect(text(button)).toBe('Stammdaten, Status und 2 weitere Bereiche');
    expect(button?.getAttribute('aria-expanded')).toBe('false');
    button?.click();
    await fixture.whenStable();
    expect(button?.getAttribute('aria-expanded')).toBe('true');
    const details = el.querySelector(`#${button?.getAttribute('aria-controls')}`);
    expect(details?.hasAttribute('hidden')).toBe(false);
    expect([...(details?.querySelectorAll('li') ?? [])].map(text)).toEqual(['Stammdaten', 'Status', 'Ehrungen', 'Ämter']);
  });

  it('asks for reads only when chosen', async () => {
    const { el, fixture } = await render();
    expect(requests.at(-1)).toEqual({ limit: 50 });
    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'all';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(requests.at(-1)).toEqual({ limit: 50, reads: 'include' });
  });

  it('shows cards with the member as title on phones', async () => {
    const { el } = await render(true);
    expect(el.querySelector('table')).toBeNull();
    expect(text(el.querySelector('li[vm-card] p'))).toBe('Bert Daten');
  });
});
