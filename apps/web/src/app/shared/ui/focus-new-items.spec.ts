import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FocusNewItems } from './focus-new-items';

@Component({
  selector: 'vm-focus-new-items-host',
  imports: [FocusNewItems],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './focus-new-items.spec.html',
})
class Host {
  readonly items = signal(['a', 'b']);
  readonly list = viewChild.required(FocusNewItems);
}

describe('FocusNewItems (N-16)', () => {
  beforeEach(() => vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList));
  afterEach(() => vi.restoreAllMocks());

  it('focuses the first new item after more items were loaded', async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    fixture.componentInstance.list().expectMore();
    fixture.componentInstance.items.set(['a', 'b', 'c', 'd']);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement?.id).toBe('item-c');
    fixture.nativeElement.remove();
  });
});
