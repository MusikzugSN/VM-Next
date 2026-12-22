import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { VmIconButton } from '../button/vm-button';
import { TOOLTIP_HIDE_DELAY, TOOLTIP_SHOW_DELAY } from './vm-tooltip';

@Component({
  imports: [VmIconButton],
  templateUrl: './vm-tooltip.spec.html',
})
class Host {}

function render() {
  const fixture = TestBed.createComponent(Host);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const [button, disabled] = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
  return { fixture, button, disabled };
}

const tooltip = () => document.querySelector<HTMLElement>('[role="tooltip"]');

describe('VmTooltip (U-09, WCAG 1.4.13)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('shows the name of an icon button after hovering and hides it when the pointer leaves', () => {
    const { button } = render();
    button.dispatchEvent(new MouseEvent('mouseenter'));
    expect(tooltip()).toBeNull();
    vi.advanceTimersByTime(TOOLTIP_SHOW_DELAY);
    expect(tooltip()?.textContent).toBe('„Probe“ löschen');
    expect(tooltip()?.getAttribute('aria-hidden')).toBe('true');
    button.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(TOOLTIP_HIDE_DELAY);
    expect(tooltip()).toBeNull();
  });

  it('stays while the pointer moves onto the tooltip', () => {
    const { button } = render();
    button.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(TOOLTIP_SHOW_DELAY);
    button.dispatchEvent(new MouseEvent('mouseleave'));
    tooltip()?.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(TOOLTIP_HIDE_DELAY * 4);
    expect(tooltip()).not.toBeNull();
    tooltip()?.dispatchEvent(new MouseEvent('mouseleave'));
    vi.advanceTimersByTime(TOOLTIP_HIDE_DELAY);
    expect(tooltip()).toBeNull();
  });

  it('closes on Escape without closing what lies around the button', () => {
    const { button } = render();
    const outer = vi.fn();
    document.body.addEventListener('keydown', outer);
    button.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(TOOLTIP_SHOW_DELAY);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tooltip()).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(outer).toHaveBeenCalledTimes(1);
    document.body.removeEventListener('keydown', outer);
  });

  it('shows at once on keyboard focus and hides on blur', () => {
    const { button } = render();
    const matches = vi.spyOn(button, 'matches').mockReturnValue(true);
    button.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(tooltip()?.textContent).toBe('„Probe“ löschen');
    button.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(tooltip()).toBeNull();
    matches.mockRestore();
  });

  it('stays hidden on a disabled button', () => {
    const { disabled } = render();
    disabled.dispatchEvent(new MouseEvent('mouseenter'));
    vi.advanceTimersByTime(TOOLTIP_SHOW_DELAY);
    expect(tooltip()).toBeNull();
  });
});
