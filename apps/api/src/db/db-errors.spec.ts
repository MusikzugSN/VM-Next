import { retryDeadlock } from './db-errors';

describe('retryDeadlock', () => {
  const deadlock = () => new Error('failed query', { cause: Object.assign(new Error('deadlock'), { code: 'ER_LOCK_DEADLOCK' }) });

  it('repeats a transaction that was chosen as deadlock victim', async () => {
    const run = vi.fn().mockRejectedValueOnce(deadlock()).mockResolvedValue('done');
    expect(await retryDeadlock(run)).toBe('done');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('gives up after three attempts and never repeats other errors', async () => {
    const stuck = vi.fn().mockImplementation(() => Promise.reject(deadlock()));
    await expect(retryDeadlock(stuck)).rejects.toThrow('failed query');
    expect(stuck).toHaveBeenCalledTimes(3);
    const broken = vi.fn().mockRejectedValue(new Error('broken'));
    await expect(retryDeadlock(broken)).rejects.toThrow('broken');
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
