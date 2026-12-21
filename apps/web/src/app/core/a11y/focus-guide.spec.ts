import { TestBed } from '@angular/core/testing';

import { FocusGuide } from './focus-guide';

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('FocusGuide (N-16)', () => {
  let main: HTMLElement;

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    main = document.body.appendChild(document.createElement('main'));
    TestBed.inject(FocusGuide).start();
  });

  afterEach(() => {
    main.remove();
    vi.restoreAllMocks();
  });

  const list = (count: number) => {
    main.innerHTML = `<h2 id="heading">Liste</h2><ul>${Array.from({ length: count }, (_, i) => `<li><button id="row-${i}">Löschen</button></li>`).join('')}</ul>`;
    return main.querySelector('ul') as HTMLUListElement;
  };

  const removeFocusedRow = async (id: string) => {
    const button = document.getElementById(id) as HTMLButtonElement;
    button.focus();
    button.closest('li')?.remove();
    await flush();
  };

  it('moves focus to the next row after a row is removed', async () => {
    list(3);
    await removeFocusedRow('row-1');
    expect(document.activeElement?.id).toBe('row-2');
  });

  it('moves focus to the previous row when the last row is removed', async () => {
    list(2);
    await removeFocusedRow('row-1');
    expect(document.activeElement?.id).toBe('row-0');
  });

  it('moves focus to the heading when the list is empty', async () => {
    list(1);
    await removeFocusedRow('row-0');
    expect(document.activeElement?.id).toBe('heading');
  });

  it('focuses the first invalid field after a submit', async () => {
    main.innerHTML = '<form><input id="name"><input id="mail"><button id="save">Speichern</button></form>';
    const form = main.querySelector('form') as HTMLFormElement;
    form.addEventListener('submit', (event) => event.preventDefault());
    (document.getElementById('save') as HTMLButtonElement).click();
    document.getElementById('mail')?.setAttribute('aria-invalid', 'true');
    await flush();
    expect(document.activeElement?.id).toBe('mail');
  });

  it('focuses a form alert when no field is invalid', async () => {
    main.innerHTML = '<form><input id="name"><button id="save">Speichern</button></form>';
    const form = main.querySelector('form') as HTMLFormElement;
    form.addEventListener('submit', (event) => event.preventDefault());
    (document.getElementById('save') as HTMLButtonElement).click();
    const alert = form.appendChild(document.createElement('p'));
    alert.id = 'problem';
    alert.setAttribute('role', 'alert');
    await flush();
    expect(document.activeElement?.id).toBe('problem');
  });

  it('returns focus to the submit button once it is enabled again', async () => {
    main.innerHTML = '<form><input id="name"><button id="save">Speichern</button></form>';
    const form = main.querySelector('form') as HTMLFormElement;
    const save = document.getElementById('save') as HTMLButtonElement;
    form.addEventListener('submit', (event) => event.preventDefault());
    save.focus();
    save.click();
    save.blur();
    save.disabled = true;
    await flush();
    expect(document.activeElement).toBe(document.body);
    save.disabled = false;
    await flush();
    expect(document.activeElement).toBe(save);
  });

  it('returns focus to the submit button only once after it was disabled', async () => {
    main.innerHTML = '<form><input id="name"><button id="save">Speichern</button></form>';
    const form = main.querySelector('form') as HTMLFormElement;
    const save = document.getElementById('save') as HTMLButtonElement;
    form.addEventListener('submit', (event) => event.preventDefault());
    save.focus();
    save.click();
    save.blur();
    save.disabled = true;
    await flush();
    save.disabled = false;
    await flush();
    save.blur();
    main.appendChild(document.createElement('p'));
    await flush();
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves focus alone when the submit button was never disabled', async () => {
    main.innerHTML = '<form><input id="name"><button id="save">Speichern</button></form>';
    const form = main.querySelector('form') as HTMLFormElement;
    const save = document.getElementById('save') as HTMLButtonElement;
    form.addEventListener('submit', (event) => event.preventDefault());
    save.focus();
    save.click();
    save.blur();
    main.appendChild(document.createElement('p'));
    await flush();
    expect(document.activeElement).toBe(document.body);
  });
});
