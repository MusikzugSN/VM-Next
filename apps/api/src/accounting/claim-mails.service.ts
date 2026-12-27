import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_ROUTES, appPath, formatEuro, type ClaimStatus } from '@vm-web/shared';
import { AccessContext } from '../access/access-context';
import { AccessRepository, type AccessUser } from '../access/access.repository';
import { describeError } from '../common/logging/describe-error';
import { AppConfig } from '../config/app-config.service';
import { MailService } from '../mail/mail.service';
import { ClubSettingsRepository } from '../settings/club-settings.repository';
import { CLAIM_MAIL_TEXTS as T, type ClaimMailFacts } from './claim-mail-texts';
import { ClaimsRepository, type ClaimDetailRow } from './claims.repository';
import { MasterDataRepository } from './master-data.repository';

const IBAN = /\b[A-Z]{2}\d{2}[ -]?(?:[A-Z]{4}[ -]?)?\d(?:[ -]?[A-Z]?\d){7,30}[A-Z]?\b/gi;

type ClaimPage = typeof APP_ROUTES.me.claim | typeof APP_ROUTES.accounting.claim;

@Injectable()
export class ClaimMailsService {
  private readonly logger = new Logger(ClaimMailsService.name);
  private queue: Promise<void> = Promise.resolve();

  constructor(
    @Inject(ClaimsRepository) private readonly claims: ClaimsRepository,
    @Inject(MasterDataRepository) private readonly master: MasterDataRepository,
    @Inject(AccessRepository) private readonly people: AccessRepository,
    @Inject(ClubSettingsRepository) private readonly club: ClubSettingsRepository,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  submitted(claimId: string): void {
    this.enqueue(async () => {
      const claim = await this.current(claimId, ['submitted']);
      if (claim) await this.tellCash(claim);
    });
  }

  decided(claimId: string, decision: 'approved' | 'rejected'): void {
    this.enqueue(() => this.tellPerson(claimId, [decision]));
  }

  posted(entryId: string, postedBy: string): void {
    this.enqueue(async () => {
      const claim = await this.claims.ofEntry(entryId);
      if (claim) await this.tellPerson(claim.id, ['paid', 'donated'], postedBy);
    });
  }

  settled(): Promise<void> {
    return this.queue;
  }

  private enqueue(work: () => Promise<void>): void {
    if (!this.mail.configured()) return;
    this.queue = this.queue.then(work).catch((error: unknown) => this.logger.warn(`Claim mail failed: ${describeError(error)}`));
  }

  private async current(claimId: string, expected: readonly ClaimStatus[]): Promise<ClaimDetailRow | null> {
    if (!(await this.master.tax()).claimMails) return null;
    const claim = (await this.claims.find(claimId))?.claim;
    return claim && expected.includes(claim.status) ? claim : null;
  }

  private async tellCash(claim: ClaimDetailRow): Promise<void> {
    const facts = await this.facts(claim, APP_ROUTES.accounting.claim);
    for (const user of await this.people.activeUsersGranted('accounting.book')) {
      if (user.id === claim.submittedById) continue;
      const access = new AccessContext(await this.people.loadAccessInput(user));
      if (access.has('accounting.book', claim.ensembleId)) await this.send(user, T.forCash.subject, T.forCash.lines(facts), facts);
    }
  }

  private async tellPerson(claimId: string, expected: readonly ClaimStatus[], actorId?: string): Promise<void> {
    const claim = await this.current(claimId, expected);
    if (!claim?.submittedById || claim.status === 'submitted' || claim.submittedById === actorId) return;
    const user = await this.people.loadUser(claim.submittedById);
    if (user?.status !== 'active') return;
    const facts = await this.facts(claim, APP_ROUTES.me.claim);
    const text = T.forPerson[claim.status];
    await this.send(user, text.subject, text.lines(facts), facts);
  }

  private async send(user: AccessUser, subject: string, lines: readonly string[], facts: ClaimMailFacts): Promise<void> {
    if (user.email) await this.mail.send({ to: user.email, subject, text: T.body(plain(user.name), lines, facts) });
  }

  private async facts(claim: ClaimDetailRow, page: ClaimPage): Promise<ClaimMailFacts> {
    return {
      claim: plain(claim.title),
      amount: formatEuro(claim.amountCents),
      ensemble: plain(claim.ensembleName),
      submittedBy: plain(claim.submittedBy),
      reason: plain(claim.rejectReason ?? ''),
      waived: claim.waived,
      link: `${this.config.get('PUBLIC_BASE_URL').replace(/\/+$/, '')}${appPath(page, { claimId: claim.id })}`,
      club: plain((await this.club.get()).clubName),
    };
  }
}

function plain(text: string): string {
  return text.replace(/[\s\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim().replace(IBAN, T.hiddenIban);
}
