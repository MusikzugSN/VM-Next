import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';

import global from '../../../../public/translate/de-DE/global.json';
import { VoiceContextStore } from '../../core/voices/voice-context.store';
import { VoiceChipPicker } from './voice-chip-picker';

const voice = (id: string, name: string) => ({ id, name, instrumentId: id.slice(0, 1) });
const groups = [
  { instrument: { id: 't', name: 'Trompete' }, voices: [voice('t1', 'Trompete 1 in B'), voice('t2', 'Trompete 2 in B')] },
  { instrument: { id: 'h', name: 'Horn' }, voices: [voice('h1', 'Horn 1 in F')] },
];

async function render(selected: string[], max: number | null = null) {
  await TestBed.configureTestingModule({
    imports: [
      VoiceChipPicker,
      TranslocoTestingModule.forRoot({ langs: { 'de-DE': global }, translocoConfig: { availableLangs: ['de-DE'], defaultLang: 'de-DE' }, preloadLangs: true }),
    ],
    providers: [{ provide: VoiceContextStore, useValue: { options: signal(groups) } }],
  }).compileComponents();
  const fixture = TestBed.createComponent(VoiceChipPicker);
  fixture.componentRef.setInput('selected', new Set(selected));
  fixture.componentRef.setInput('max', max);
  fixture.detectChanges();
  const toggled: string[] = [];
  fixture.componentInstance.toggled.subscribe((id) => toggled.push(id));
  return { fixture, el: fixture.nativeElement as HTMLElement, toggled };
}

const chips = (el: HTMLElement) => [...el.querySelectorAll('button')].map((b) => [b.textContent?.trim(), b.getAttribute('aria-pressed'), b.disabled]);

describe('VoiceChipPicker (M-2, M-7, N-6)', () => {
  it('groups the voices by instrument and reports a click', async () => {
    const { el, toggled } = await render(['t2']);
    expect([...el.querySelectorAll('[role=group] > span')].map((s) => s.textContent?.trim())).toEqual(['Trompete', 'Horn']);
    expect(chips(el)).toEqual([
      ['Trompete 1 in B', 'false', false],
      ['Trompete 2 in B', 'true', false],
      ['Horn 1 in F', 'false', false],
    ]);
    el.querySelector('button')?.click();
    expect(toggled).toEqual(['t1']);
  });

  it('filters by instrument and voice name', async () => {
    const { fixture, el } = await render([]);
    const input = el.querySelector('input') as HTMLInputElement;
    input.value = 'horn';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(chips(el).map(([name]) => name)).toEqual(['Horn 1 in F']);
    input.value = 'xyz';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Es wurde keine Stimme gefunden.');
  });

  it('disables further voices at the limit but keeps the chosen ones', async () => {
    const { el } = await render(['t1', 'h1'], 2);
    expect(chips(el)).toEqual([
      ['Trompete 1 in B', 'true', false],
      ['Trompete 2 in B', 'false', true],
      ['Horn 1 in F', 'true', false],
    ]);
  });
});
