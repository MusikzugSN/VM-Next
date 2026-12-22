import { Logger } from '@nestjs/common';
import type { AppConfig } from '../config/app-config.service';
import { MaintenanceService } from './maintenance.service';

const TODAY = '2026-12-22';

describe('MaintenanceService (V-23, V-25)', () => {
  let service: MaintenanceService;

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    service = new MaintenanceService({ get: (key: string) => (key === 'NODE_ENV' ? 'test' : 'Europe/Berlin') } as unknown as AppConfig);
  });

  afterEach(() => vi.restoreAllMocks());

  it('runs the tasks in the fixed order, whatever the order of registration', async () => {
    const calls: string[] = [];
    service.register('stalledImportsReleased', async () => calls.push('imports'));
    service.register('membersReduced', async () => calls.push('members'));
    service.register('formPdfsRemoved', async () => calls.push('forms'));
    await service.run(TODAY);
    expect(calls).toEqual(['members', 'forms', 'imports']);
  });

  it('goes on after a failure and repeats only the failed task on that day', async () => {
    const first = vi.fn(async () => 1);
    const second = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error('no connection')).mockResolvedValue(2);
    const third = vi.fn(async () => 3);
    service.register('membersReduced', first);
    service.register('changeRequestsApplied', second);
    service.register('auditEntriesPruned', third);

    expect(await service.runDue(TODAY)).toEqual({ results: { membersReduced: 1, auditEntriesPruned: 3 }, failed: ['changeRequestsApplied'] });
    expect(await service.runDue(TODAY)).toEqual({ results: { changeRequestsApplied: 2 }, failed: [] });
    expect(await service.runDue(TODAY)).toEqual({ results: {}, failed: [] });
    expect([first, second, third].map((task) => task.mock.calls.length)).toEqual([1, 2, 1]);

    await service.runDue('2026-12-23');
    expect(first).toHaveBeenLastCalledWith('2026-12-23');
  });

  it('refuses a second task with the same name', () => {
    service.register('membersReduced', async () => 0);
    expect(() => service.register('membersReduced', async () => 0)).toThrow('registered twice');
  });
});
