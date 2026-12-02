import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { MemberCustomFieldsResponse } from '@vm-web/shared';
import { of } from 'rxjs';

import global from '../../../../../public/translate/de-DE/global.json';
import members from '../../../../../public/translate/de-DE/members.scope.json';
import { ApiClient } from '../../../core/api/api-client';
import { MemberCustomFields } from './member-custom-fields';

const ANNA = '01900000-0000-7000-8000-000000000001';
const SIZE = '01900000-0000-7000-8000-000000000002';
const L = '01900000-0000-7000-8000-000000000003';
const response = (canWrite: boolean, fields = true): MemberCustomFieldsResponse => ({
  fields: fields ? [{ id: SIZE, name: 'T-Shirt', type: 'select', required: false, purpose: 'Kleidung', position: 0, options: [{ id: L, label: 'L' }] }] : [],
  values: { [SIZE]: L },
  canWrite,
});

async function render(data: MemberCustomFieldsResponse) {
  await TestBed.configureTestingModule({
    imports: [
      MemberCustomFields,
      TranslocoTestingModule.forRoot({ langs: { 'de-DE': global, 'members/de-DE': members }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true }),
    ],
    providers: [{ provide: ApiClient, useValue: { get: () => of(data), post: () => of(data) } }],
  }).compileComponents();
  const fixture = TestBed.createComponent(MemberCustomFields);
  fixture.componentRef.setInput('memberId', ANNA);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('MemberCustomFields (V-2)', () => {
  it('shows the values with option labels and an edit button for writers', async () => {
    const el = await render(response(true));
    expect(el.querySelector('h2')?.textContent).toBe('Weitere Angaben');
    expect(el.querySelector('dt')?.textContent).toBe('T-Shirt');
    expect(el.querySelector('dd')?.textContent?.trim()).toBe('L');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Bearbeiten'))).toBe(true);
  });

  it('stays hidden without fields', async () => {
    const el = await render(response(false, false));
    expect(el.querySelector('section')).toBeNull();
  });
});
