import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { AccountingOptionsResponse, EntryDetailsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import accounting from '../../../../../public/translate/de-DE/accounting.scope.json';
import global from '../../../../../public/translate/de-DE/global.json';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { EntryPage } from './entry-page';

const id = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

const OPTIONS: AccountingOptionsResponse = {
  accounts: [{ id: id(1), name: 'Vereinskonto', ensemble: { id: id(9), name: 'Verein' }, openingOn: '2026-01-01', archived: false, canBook: true }],
  categories: [
    { id: id(2), name: 'Noten', direction: 'expense', sphere: 'purpose', archived: false },
    { id: id(3), name: 'GEMA', direction: 'expense', sphere: 'ideal', archived: false },
  ],
  areas: [],
  projects: [],
  receiptEnsembles: [{ id: id(9), name: 'Verein' }],
  contacts: [],
  today: '2026-03-15',
  closedThrough: null,
  smallBusiness: true,
};

const DRAFT: EntryDetailsResponse = {
  id: id(5),
  kind: 'booking',
  status: 'draft',
  number: null,
  accountId: id(1),
  counterAccountId: null,
  bookedOn: '2026-03-01',
  amountCents: -10_000,
  text: 'Einkauf',
  contact: null,
  splits: [],
  receipts: [],
  log: [],
  reverses: null,
  reversedBy: null,
  claim: null,
  canEdit: true,
};

describe('EntryPage (BU-4, BU-9)', () => {
  async function render(entry: EntryDetailsResponse) {
    const posts: { url: string; body: unknown }[] = [];
    const api = {
      get: (url: string) => of(url.endsWith('/options') ? OPTIONS : entry),
      postVoid: (url: string, body: unknown) => {
        posts.push({ url, body });
        return of(undefined);
      },
    };
    const confirm = vi.fn(async () => true);
    await TestBed.configureTestingModule({
      imports: [EntryPage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'accounting/de-DE': accounting }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [
        provideRouter([]),
        { provide: ApiClient, useValue: api },
        { provide: ConfirmService, useValue: { confirm } },
        { provide: ActionRunner, useValue: { runOnce: async (request: () => unknown) => (request(), true) } },
        { provide: AccountingCountStore, useValue: { refresh: () => undefined } },
        { provide: SessionStore, useValue: { can: () => true } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EntryPage);
    fixture.componentRef.setInput('entryId', entry.id);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    const categories = () => [...el.querySelectorAll('select')].filter((select) => select.querySelector('optgroup'));
    const choose = (select: HTMLSelectElement, value: string) => {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    };
    return { fixture, el, posts, confirm, button, categories, choose };
  }

  it('names what is missing instead of posting', async () => {
    const { fixture, el, posts, confirm, button } = await render(DRAFT);
    button('Festschreiben')?.click();
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Wähle für jeden Teil eine Kategorie');
    expect(confirm).not.toHaveBeenCalled();
    expect(posts).toEqual([]);
  });

  it('keeps a new part when the next change follows before rendering', async () => {
    const { fixture, button, categories, choose } = await render(DRAFT);
    button('Teil hinzufügen')?.click();
    choose(categories()[0], id(2));
    await fixture.whenStable();
    expect(categories().map((select) => select.value)).toEqual([id(2), '']);
  });

  it('saves the draft before it is posted', async () => {
    const { fixture, posts, button, categories, choose } = await render(DRAFT);
    choose(categories()[0], id(2));
    await fixture.whenStable();
    button('Festschreiben')?.click();
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[0].url).toContain('/update-details');
    expect(posts[0].body).toMatchObject({ amountCents: -10_000, splits: [{ amountCents: -10_000, categoryId: id(2), sphere: 'purpose' }] });
    expect(posts[1].url).toMatch(/\/post$/);
  });

  it('offers only the reversal once posted', async () => {
    const { button, categories } = await render({ ...DRAFT, status: 'posted', number: '2026-0001' });
    expect(button('Stornieren')).toBeDefined();
    expect(button('Festschreiben')).toBeUndefined();
    expect(button('Löschen')).toBeUndefined();
    expect(categories()).toHaveLength(0);
  });
});
