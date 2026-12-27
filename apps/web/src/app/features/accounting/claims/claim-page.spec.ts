import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { AccountingOptionsResponse, ClaimDetailsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import accounting from '../../../../../public/translate/de-DE/accounting.scope.json';
import global from '../../../../../public/translate/de-DE/global.json';
import { AccountingCountStore } from '../../../core/accounting/accounting-count.store';
import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { ClaimPage } from './claim-page';

const id = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const REASON = 'Der Automat druckt keine Quittung.';
const youth = { id: id(9), name: 'Jugend' };

const OPTIONS: AccountingOptionsResponse = {
  accounts: [{ id: id(1), name: 'Jugendkasse', ensemble: youth, openingOn: '2026-01-01', archived: false, canBook: true }],
  categories: [{ id: id(2), name: 'Raummiete', direction: 'expense', sphere: 'purpose', archived: false }],
  areas: [],
  projects: [],
  receiptEnsembles: [youth],
  contacts: [],
  today: '2026-12-20',
  closedThrough: null,
  smallBusiness: true,
};

const shared = { spentOn: '2026-12-17', travel: null, receipt: null, missingReason: null };
const CLAIM: ClaimDetailsResponse = {
  ibanMissing: false,
  canCertify: false,
  certificates: [],
  id: id(5),
  title: 'Zeltlager',
  status: 'submitted',
  amountCents: 5240,
  waived: false,
  submittedBy: 'Mia',
  submittedAt: '2026-12-18T10:00:00.000Z',
  ensemble: youth,
  project: null,
  items: [
    { ...shared, id: id(6), text: 'Bastelbedarf', amountCents: 4890, receipt: { id: id(8), fileName: 'bon.pdf', mime: 'application/pdf' } },
    { ...shared, id: id(7), text: 'Parkautomat', amountCents: 350, missingReason: REASON },
  ],
  iban: null,
  rejectReason: null,
  decidedBy: null,
  decidedAt: null,
  entryId: null,
  isOwn: false,
  canDecide: true,
  canWithdrawDecision: false,
  canDelete: false,
};

describe('ClaimPage (BU-21)', () => {
  it('names items without receipt and their reason before and while approving', async () => {
    await TestBed.configureTestingModule({
      imports: [ClaimPage, TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'accounting/de-DE': accounting }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true })],
      providers: [
        provideRouter([]),
        { provide: ApiClient, useValue: { get: (url: string) => of(url.endsWith('/options') ? OPTIONS : CLAIM) } },
        { provide: ConfirmService, useValue: {} },
        { provide: ActionRunner, useValue: {} },
        { provide: AccountingCountStore, useValue: { refresh: () => undefined } },
        { provide: SessionStore, useValue: { can: () => true } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ClaimPage);
    fixture.componentRef.setInput('claimId', CLAIM.id);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const [receipt, missing] = [...page.querySelectorAll('section ul > li')].map((row) => row.textContent ?? '');
    expect(receipt).not.toContain('Ohne Beleg');
    expect(missing).toContain('Ohne Beleg');
    expect(missing).toContain(`Begründung: ${REASON}`);

    [...page.querySelectorAll('button')].find((button) => button.textContent?.includes('Annehmen'))?.click();
    await fixture.whenStable();
    const hint = document.getElementById(`approve-missing-${id(7)}`);
    expect(hint?.textContent).toBe(`Ohne Beleg. Begründung: ${REASON}`);
    expect(document.querySelectorAll(`[aria-describedby="${hint?.id}"]`)).toHaveLength(1);
    expect(document.getElementById(`approve-missing-${id(6)}`)).toBeNull();
  });
});
