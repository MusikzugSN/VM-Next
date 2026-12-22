import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { provideZard } from '@vm-web/ui/zard/core/provider/providezard';

import global from '../../../../public/translate/de-DE/global.json';
import { provideActionIcons } from './action-icons';
import { DownloadMenu, type DownloadOption } from './download-menu';

@Component({
  selector: 'vm-download-menu-host',
  imports: [DownloadMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './download-menu.spec.html',
})
class Host {
  readonly options = signal<readonly DownloadOption[]>([]);
}

async function render(options: readonly DownloadOption[]) {
  TestBed.configureTestingModule({
    imports: [TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' } })],
    providers: [provideActionIcons(), provideZard()],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.options.set(options);
  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();
  return fixture;
}

describe('DownloadMenu (U-04)', () => {
  afterEach(() => document.body.replaceChildren());

  it('links a single format directly as „Herunterladen“', async () => {
    const fixture = await render([{ href: '/export?format=xlsx', format: 'excel' }]);
    const link = fixture.nativeElement.querySelector('a[download]') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Herunterladen');
    expect(link.getAttribute('href')).toBe('/export?format=xlsx');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  it('offers several formats in a menu behind „Herunterladen“', async () => {
    const fixture = await render([
      { href: '/export?format=pdf', format: 'pdf' },
      { href: '/export?format=json', format: 'json' },
      { href: '/export?target=association', format: 'pdf', labelKey: 'common.actions.download' },
    ]);
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(trigger.textContent?.trim()).toBe('Herunterladen');
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    trigger.click();
    await fixture.whenStable();
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[download]')];
    expect(links.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['PDF', '/export?format=pdf'],
      ['JSON', '/export?format=json'],
      ['Herunterladen', '/export?target=association'],
    ]);
  });
});
