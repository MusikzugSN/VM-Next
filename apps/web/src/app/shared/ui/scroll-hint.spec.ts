import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ScrollHint } from './scroll-hint';

@Component({ imports: [ScrollHint], template: '<div vmScrollHint><p>Inhalt</p></div>' })
class Host {}

describe('ScrollHint', () => {
  it.each([
    ['top', 0, 300, [false, true]],
    ['middle', 100, 300, [true, true]],
    ['bottom', 200, 300, [true, false]],
    ['no overflow', 0, 100, [false, false]],
  ])('marks where more content follows: %s', async (_, scrollTop, scrollHeight, expected) => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const element = (fixture.nativeElement as HTMLElement).querySelector('div') as HTMLElement;
    for (const [key, value] of Object.entries({ scrollTop, scrollHeight, clientHeight: 100 })) Object.defineProperty(element, key, { configurable: true, value });
    element.dispatchEvent(new Event('scroll'));
    expect([element.hasAttribute('data-more-above'), element.hasAttribute('data-more-below')]).toEqual(expected);
  });
});
