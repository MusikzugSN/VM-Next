import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import { VmConfirmDialogService, VmToastService } from '@vm-web/ui';


import { ActionRunner, ConfirmService } from './action-runner';

interface ConfirmConfig {
  zTitle: string;
  zOnOk: () => void;
}

describe('ConfirmService.confirmedDelete', () => {
  const sonner = { success: vi.fn(), error: vi.fn(() => 'error-1'), dismiss: vi.fn() };
  const confirm = vi.fn<(config: ConfirmConfig) => { closed: Promise<void> }>();
  let service: ConfirmService;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        { provide: VmToastService, useValue: sonner },
        { provide: VmConfirmDialogService, useValue: { confirm } },
        { provide: TranslocoService, useValue: { translate: (key: string) => key } },
      ],
    });
    service = TestBed.inject(ConfirmService);
  });

  it('closes open errors so they do not cover the question, but keeps „Rückgängig“', async () => {
    confirm.mockReturnValue({ closed: Promise.resolve() });
    const runner = TestBed.inject(ActionRunner);
    await runner.run(async () => 1, { success: { key: 'removed', undo: () => undefined } });
    void runner.run(() => Promise.reject(new Error('boom')));
    await vi.waitFor(() => expect(sonner.error).toHaveBeenCalledOnce());
    await service.confirmDelete('title', 'text');
    expect(sonner.dismiss).toHaveBeenCalledWith('error-1');
    expect(sonner.dismiss).not.toHaveBeenCalledWith();
  });

  it('does not run the action when cancelled', async () => {
    confirm.mockReturnValue({ closed: Promise.resolve() });
    const request = vi.fn(() => of(undefined));

    await expect(service.confirmedDelete('title', 'text', {}, request)).resolves.toBeUndefined();
    expect(request).not.toHaveBeenCalled();
    expect(sonner.success).not.toHaveBeenCalled();
  });

  it('runs the action after confirming and shows the success toast', async () => {
    confirm.mockImplementation((config) => {
      config.zOnOk();
      return { closed: Promise.resolve() };
    });

    const result = await service.confirmedDelete('title', 'text', { name: 'A' }, () => of(1), { success: { key: 'deleted' } });

    expect(result).toEqual({ value: 1 });
    expect(sonner.success).toHaveBeenCalledWith('deleted');
  });

  it('returns undefined and shows the error when the deletion fails', async () => {
    confirm.mockImplementation((config) => {
      config.zOnOk();
      return { closed: Promise.resolve() };
    });

    await expect(service.confirmedDelete('title', 'text', {}, () => throwError(() => new Error('boom')))).resolves.toBeUndefined();
    expect(sonner.error).toHaveBeenCalledWith('errors.unknown', expect.anything());
  });
});
