import { Inject, Injectable } from '@nestjs/common';
import { addDays, earliestExitDate, EXITED_STATUS_KEY, noticeDateProblem, reasonRequiresNotice, type ChangeStatusBody, type ExitMemberBody, type ExitPreviewQuery, type ExitPreviewResponse, type StatusHistoryResponse } from '@vm-web/shared';
import { ProblemException } from '../common/problem-details/problem.exception';
import { StatuteService } from '../member-settings/statute.service';
import { AuditRecorder } from '../members-core/audit/audit-recorder';
import { MemberScopeService } from '../members-core/member-scope.service';
import { exitReasonRef, selectableStatuses, statusRef } from './member-display';
import { MemberRecordsRepository } from './member-records.repository';
import { MembersRepository } from './members.repository';

@Injectable()
export class MemberStatusService {
  constructor(
    @Inject(MemberRecordsRepository)
    private readonly records: MemberRecordsRepository,
    @Inject(MembersRepository) private readonly members: MembersRepository,
    @Inject(StatuteService) private readonly statute: StatuteService,
    @Inject(MemberScopeService) private readonly scope: MemberScopeService,
    @Inject(AuditRecorder) private readonly audit: AuditRecorder,
  ) {}

  async history(memberId: string): Promise<StatusHistoryResponse> {
    if (!(await this.records.member(memberId))) throw ProblemException.notFound();
    const today = this.scope.today();
    const content = await this.statute.at(today);
    const rows = await this.members.statusRows(memberId);
    return {
      items: rows.map((r) => ({
        id: r.id,
        status: statusRef(content, r.statusKey),
        validFrom: r.validFrom,
        validTo: r.validTo,
        exitReason: r.exitReasonKey ? exitReasonRef(content, r.exitReasonKey) : null,
        noticeDate: r.noticeDate,
        deviationReason: r.deviationReason,
      })),
      statuses: selectableStatuses(content, EXITED_STATUS_KEY),
      minValidFrom: rows[0] ? addDays(rows[0].validFrom, 1) : today,
    };
  }

  async change(memberId: string, userId: string, body: ChangeStatusBody): Promise<StatusHistoryResponse> {
    const content = await this.statute.at(body.validFrom);
    if (!selectableStatuses(content, EXITED_STATUS_KEY).some((s) => s.key === body.statusKey)) {
      throw ProblemException.validation([{ path: '/body/statusKey', code: 'invalid_value' }]);
    }
    const result = await this.records.changeStatus(memberId, body.statusKey, body.validFrom, userId);
    if (result === 'not-found') throw ProblemException.notFound();
    if (result === 'date-conflict') throw ProblemException.validation([{ path: '/body/validFrom', code: 'too_small' }], 'validFrom must be after the latest status');
    this.audit.diff(
      {
        status: result.before?.statusKey ?? null,
        validFrom: result.before?.validFrom ?? null,
      },
      { status: body.statusKey, validFrom: body.validFrom },
      { prefix: 'status' },
    );
    return this.history(memberId);
  }

  async exitPreview(memberId: string, { noticeDate, exitDate }: ExitPreviewQuery): Promise<ExitPreviewResponse> {
    if (!(await this.records.member(memberId))) throw ProblemException.notFound();
    const notice = noticeDate ?? this.scope.today();
    const content = await this.statute.at(notice);
    const earliest = earliestExitDate(notice, content.notice);
    const { exitReasons } = await this.statute.at(exitDate ?? earliest);
    const [latest] = await this.members.statusRows(memberId);
    const account = await this.records.accountOf(memberId);
    return {
      today: this.scope.today(),
      noticeDate: notice,
      earliestExitDate: earliest,
      minExitDate: latest ? latest.validFrom : notice,
      notice: content.notice,
      reasons: exitReasons.map((r) => ({ key: r.key, name: r.name, requiresNotice: reasonRequiresNotice(r) })),
      account: {
        status: account?.status ?? 'none',
        name: account?.name ?? null,
      },
      alreadyExited: latest?.statusKey === EXITED_STATUS_KEY,
    };
  }

  async exit(memberId: string, userId: string, body: ExitMemberBody): Promise<StatusHistoryResponse> {
    const reason = (await this.statute.at(body.exitDate)).exitReasons.find((r) => r.key === body.reasonKey);
    if (!reason) throw ProblemException.validation([{ path: '/body/reasonKey', code: 'invalid_value' }]);
    const { noticeDate, deviationReason } = reasonRequiresNotice(reason) ? await this.checkedNotice(body) : { noticeDate: null, deviationReason: null };

    const result = await this.records.exit(memberId, {
      exitedKey: EXITED_STATUS_KEY,
      exitDate: body.exitDate,
      noticeDate,
      reasonKey: body.reasonKey,
      deviationReason,
      lockAccount: body.lockAccount,
      userId,
    });
    if (result.status !== 'exited') throw exitProblem(result.status);

    this.audit.diff(
      { status: result.before?.statusKey ?? null },
      {
        status: EXITED_STATUS_KEY,
        exitDate: body.exitDate,
        noticeDate,
        reason: body.reasonKey,
        deviationReason,
        accountLocked: result.lockedAccount ? true : null,
      },
      { prefix: 'exit' },
    );
    return this.history(memberId);
  }

  private async checkedNotice(body: ExitMemberBody): Promise<{ noticeDate: string; deviationReason: string | null }> {
    if (body.noticeDate === null) throw ProblemException.validation([{ path: '/body/noticeDate', code: 'required' }]);
    const problem = noticeDateProblem(body.noticeDate, body.exitDate, this.scope.today());
    if (problem) throw ProblemException.validation([{ path: '/body/noticeDate', code: problem }]);
    const earliest = earliestExitDate(body.noticeDate, (await this.statute.at(body.noticeDate)).notice);
    if (body.exitDate >= earliest) return { noticeDate: body.noticeDate, deviationReason: null };
    if (!body.deviationReason) throw ProblemException.conflict('notice-period-violated', `Earliest exit date is ${earliest}`);
    return { noticeDate: body.noticeDate, deviationReason: body.deviationReason };
  }
}

function exitProblem(status: 'not-found' | 'already-exited' | 'date-conflict' | 'last-admin'): ProblemException {
  switch (status) {
    case 'not-found':
      return ProblemException.notFound();
    case 'date-conflict':
      return ProblemException.validation([{ path: '/body/exitDate', code: 'too_small' }], 'exitDate before the latest status');
    default:
      return ProblemException.conflict(status);
  }
}
