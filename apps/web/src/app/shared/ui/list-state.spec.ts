import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTransloco } from '@jsverse/transloco';

import type { CursorList } from '../../core/api/cursor-list';
import { ListState } from './list-state';

const items = signal(['a', 'b']);
const loading = signal(false);
const fakeList = {
  items,
  loading,
  loaded: signal(true),
  error: signal(null),
  hasMore: signal(true),
  reload: () => undefined,
  loadMore: () => loading.set(true),
} as unknown as CursorList<unknown>;

@Component({
  selector: 'vm-list-state-host',
  imports: [ListState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul>
      @for (item of items(); track item) {
        <li><a [id]="'item-' + item" href="#">{{ item }}</a></li>
      }
    </ul>
    <vm-list-state [list]="list" />
  `,
})
class Host {
  readonly items = items;
  readonly list = fakeList;
}

describe('ListState (N-16)', () => {
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    TestBed.configureTestingModule({ providers: [provideTransloco({ config: { availableLangs: ['de-DE'], defaultLang: 'de-DE' } })] });
  });

  afterEach(() => vi.restoreAllMocks());

  it('focuses the first new item after „Mehr laden“', async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('vm-list-state button') as HTMLButtonElement;
    button.click();
    await fixture.whenStable();
    items.set(['a', 'b', 'c', 'd']);
    loading.set(false);
    await fixture.whenStable();
    expect(document.activeElement?.id).toBe('item-c');
    fixture.nativeElement.remove();
  });
});
