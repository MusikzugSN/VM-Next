import { Logger } from '@nestjs/common';
import { MAIL_QUEUE, MailingService } from './mailing.service';

describe('MailingService', () => {
  it('logs a failed run of the mail queue and tries again at the next interval', async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const club = { get: vi.fn().mockRejectedValue(new Error('no database, anna@example.org')) };
    const service = Object.create(MailingService.prototype) as MailingService;
    Object.assign(service, { logger: new Logger(), running: null, club, config: { get: () => 'production' } });
    service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(2 * MAIL_QUEUE.intervalMs);
    service.onModuleDestroy();
    expect(club.get).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(2);
    expect(String(log.mock.calls[0][1])).toContain('***@example.org');
    log.mockRestore();
    vi.useRealTimers();
  });
});
