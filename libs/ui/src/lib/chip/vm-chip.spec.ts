import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { VmChip } from './vm-chip';

@Component({
  imports: [VmChip],
  template: `
    <button vm-chip [selected]="on()">Trompete 1</button>
    <button vm-chip role="radio" [attr.aria-checked]="on()" [selected]="on()">Horn</button>
  `,
})
class ChipHost {
  readonly on = signal(false);
}

describe('VmChip', () => {
  it('reports its state as aria-pressed, or leaves it to aria-checked as a radio', () => {
    const fixture = TestBed.createComponent(ChipHost);
    fixture.detectChanges();
    const [toggle, radio] = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(toggle.getAttribute('type')).toBe('button');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(radio.hasAttribute('aria-pressed')).toBe(false);
    expect(toggle.querySelector('ng-icon')).toBeNull();

    fixture.componentInstance.on.set(true);
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(radio.getAttribute('aria-checked')).toBe('true');
    expect(toggle.classList).toContain('bg-primary-soft');
    expect(toggle.querySelector('ng-icon')).not.toBeNull();
  });
});
