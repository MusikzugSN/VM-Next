import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { KeepFocus } from './keep-focus';

@Component({
  selector: 'vm-keep-focus-host',
  imports: [KeepFocus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul vmKeepFocus>
      @for (id of ids(); track id; let first = $first) {
        <li>
          <button [id]="'up-' + id" [disabled]="first">hoch</button>
          <button [id]="'down-' + id">runter</button>
        </li>
      }
    </ul>
    <button id="outside">außen</button>
  `,
})
class Host {
  readonly ids = signal(['a', 'b', 'c']);
}

describe('KeepFocus (N-8, N-9, N-16)', () => {
  const setup = async () => {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const focus = (id: string) => document.getElementById(id)?.focus();
    const reorder = async (ids: string[]) => {
      fixture.componentInstance.ids.set(ids);
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      return document.activeElement?.id;
    };
    return { focus, reorder };
  };

  it('keeps the focus on the button of the moved entry', async () => {
    const { focus, reorder } = await setup();
    focus('up-c');
    expect(await reorder(['a', 'c', 'b'])).toBe('up-c');
  });

  it('moves on to the other arrow once the entry is at the top', async () => {
    const { focus, reorder } = await setup();
    focus('up-b');
    expect(await reorder(['b', 'a', 'c'])).toBe('down-b');
  });

  it('leaves the focus alone outside the list', async () => {
    const { focus, reorder } = await setup();
    focus('up-c');
    focus('outside');
    expect(await reorder(['a', 'c', 'b'])).toBe('outside');
  });
});
