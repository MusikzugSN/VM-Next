import { announcementOf, ToastAnnouncer } from './toast-announcer';

describe('ToastAnnouncer', () => {
  let announcer: ToastAnnouncer;
  const region = (live: string) => document.querySelector(`[data-toast-announcer="${live}"]`) as HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    announcer = new ToastAnnouncer(document);
  });

  afterEach(() => {
    announcer.destroy();
    vi.useRealTimers();
  });

  it('keeps both live regions in the page before any toast appears', () => {
    expect(region('polite').getAttribute('role')).toBe('status');
    expect(region('assertive').getAttribute('role')).toBe('alert');
    expect(region('polite').textContent).toBe('');
  });

  it('announces success politely and errors at once', () => {
    announcer.update([{ id: 1, title: 'Gespeichert.', type: 'success' }]);
    vi.runAllTimers();
    expect(region('polite').textContent).toBe('Gespeichert.');
    announcer.update([{ id: 1, title: 'Gespeichert.', type: 'success' }, { id: 2, title: 'Das hat nicht geklappt.', important: true }]);
    vi.runAllTimers();
    expect(region('assertive').textContent).toBe('Das hat nicht geklappt.');
  });

  it('announces each toast only once', () => {
    announcer.update([{ id: 1, title: 'Gespeichert.' }]);
    vi.runAllTimers();
    region('polite').textContent = '';
    announcer.update([{ id: 1, title: 'Gespeichert.' }]);
    vi.runAllTimers();
    expect(region('polite').textContent).toBe('');
  });

  it('removes the live regions when destroyed', () => {
    announcer.destroy();
    expect(region('polite')).toBeNull();
    announcer = new ToastAnnouncer(document);
  });
});

describe('announcementOf', () => {
  it('joins title and description and skips toasts without text', () => {
    expect(announcementOf({ id: 1, title: 'Titel.', description: 'Mehr.' })).toEqual({ text: 'Titel. Mehr.', urgent: false });
    expect(announcementOf({ id: 2, type: 'error', title: 'Fehler.' })).toEqual({ text: 'Fehler.', urgent: true });
    expect(announcementOf({ id: 3 })).toBeNull();
  });
});
