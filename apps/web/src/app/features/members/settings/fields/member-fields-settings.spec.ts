import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { MemberFieldsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../../public/translate/de-DE/global.json';
import members from '../../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../../core/api/api-client';
import { MemberFieldsSettings } from './member-fields-settings';

const fields: MemberFieldsResponse = {
  items: [
    { id: '01900000-0000-7000-8000-000000000001', name: 'Instrument', type: 'text', required: true, purpose: 'Register planen', position: 0, options: [] },
    { id: '01900000-0000-7000-8000-000000000002', name: 'T-Shirt', type: 'select', required: false, purpose: 'Kleidung bestellen', position: 1, options: [{ id: '01900000-0000-7000-8000-000000000003', label: 'M' }] },
  ],
};

describe('MemberFieldsSettings (V-2, V-26)', () => {
  it('lists the fields with purpose and required flag', async () => {
    await TestBed.configureTestingModule({
      imports: [
        MemberFieldsSettings,
        TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true }),
      ],
      providers: [{ provide: ApiClient, useValue: { get: () => of(fields), post: () => of(fields) } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(MemberFieldsSettings);
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Instrument');
    expect(text).toContain('Pflichtangabe');
    expect(text).toContain('Zweck: Register planen');
    expect(text).toContain('T-Shirt');
    expect(text).toContain('freiwillig');
    expect(text).toMatch(/Auswahl\s+·\s+M/);
  });
});
