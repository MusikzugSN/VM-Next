import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import {
  PROBLEM_CONTENT_TYPE,
  PROBLEM_TYPE_PREFIX,
  type ProblemCode,
  type ProblemDetails,
} from '@vm-web/shared';
import type { Request, Response } from 'express';
import { ProblemException } from './problem.exception';
import { describeErrorWithStack } from '../logging/describe-error';

const TITLES: Record<ProblemCode, string> = {
  'validation-failed': 'Validation failed',
  unauthenticated: 'Authentication required',
  'account-blocked': 'Account blocked',
  'csrf-invalid': 'CSRF token invalid',
  forbidden: 'Forbidden',
  'not-found': 'Not found',
  'folder-not-found': 'Folder not found',
  'event-not-found': 'Event not found',
  conflict: 'Conflict',
  'name-taken': 'Name already taken',
  'in-use': 'Still in use',
  'sheet-exists': 'Sheet already exists',
  'last-admin': 'Last administrator',
  'not-default-role': 'Not a default role',
  'upload-not-pending': 'Upload already decided',
  'root-ensemble': 'Root ensemble cannot be changed',
  'invalid-hierarchy': 'Invalid ensemble hierarchy',
  'unsupported-media-type': 'Unsupported media type',
  'payload-too-large': 'Payload too large',
  'print-too-large': 'Print job too large',
  'print-busy': 'Print service busy',
  'login-failed': 'Login failed',
  'version-not-planned': 'Version is no longer planned',
  'version-date-taken': 'A version with this date exists',
  'rule-version-order': 'A new version must start after the latest one',
  'rule-overlap': 'Rule versions overlap',
  'rules-invalid': 'The rules would be incomplete on some day',
  'notice-period-violated': 'Notice period not met',
  'already-exited': 'Member already exited',
  'guardian-required': 'Guardian required',
  'membership-limit-exceeded': 'Membership limit exceeded',
  'membership-overlap': 'Person already in a membership',
  'no-member-linked': 'No member linked to this account',
  'account-permission-missing': 'Account permission missing',
  'idp-unavailable': 'Identity server not available',
  'already-linked': 'Account already linked',
  'form-code-locked': 'Form code locked',
  'form-code-mismatch': 'Birth date does not match',
  'form-code-invalid': 'Form code not usable',
  'privacy-notice-unavailable': 'Privacy notice not available',
  'mail-not-configured': 'E-mail sending not configured',
  'mail-no-address': 'No e-mail address for the test mail',
  'rate-limited': 'Too many requests',
  'import-invalid-file': 'Import file not readable',
  'import-busy': 'Another import is running',
  'import-not-ready': 'Import not ready',
  'import-rollback-blocked': 'Import cannot be rolled back',
  'import-rollback-expired': 'Import rollback period has ended',
  'entry-posted': 'Entry is posted',
  'entry-of-claim': 'Entry belongs to an expense claim',
  'receipt-of-claim': 'Receipt belongs to an expense claim',
  'claim-decided': 'Claim is already decided',
  'own-claim': 'Own claims need another person',
  'claim-not-donated': 'Claim is not a posted donation',
  'donation-certificate-exists': 'Donation certificate already exists',
  'donation-notice-expired': 'Tax notice has expired',
  'donation-settings-incomplete': 'Donation settings are incomplete',
  'entry-incomplete': 'Entry is incomplete',
  'entry-already-reversed': 'Entry is already reversed',
  'period-closed': 'Period is closed',
  'account-in-use': 'Account is in use',
  'closing-blocked': 'Closing is blocked',
  'audit-finished': 'Cash audit is finished',
  'audit-incomplete': 'Cash audit is incomplete',
  'internal-error': 'Internal error',
};

function codeForStatus(status: number): ProblemCode {
  switch (status) {
    case 400:
      return 'validation-failed';
    case 401:
      return 'unauthenticated';
    case 403:
      return 'forbidden';
    case 404:
    case 405:
      return 'not-found';
    case 409:
      return 'conflict';
    case 413:
      return 'payload-too-large';
    case 415:
      return 'unsupported-media-type';
    default:
      return status >= 500 ? 'internal-error' : 'validation-failed';
  }
}

export function toProblemDetails(exception: unknown, instance: string): ProblemDetails {
  let status = 500;
  let code: ProblemCode = 'internal-error';
  let detail: string | undefined;
  let errors: ProblemDetails['errors'];

  if (exception instanceof ProblemException) {
    ({ status, code, errors } = exception);
    detail = status < 500 ? exception.detail : undefined;
  } else if (exception instanceof HttpException) {
    status = exception.getStatus();
    code = codeForStatus(status);
    detail = status < 500 ? exception.message : undefined;
  } else if (isHttpError(exception)) {
    status = exception.status;
    code = codeForStatus(status);
    detail = status < 500 ? exception.message : undefined;
  }

  return {
    type: PROBLEM_TYPE_PREFIX + code,
    title: TITLES[code],
    status,
    ...(detail ? { detail } : {}),
    instance,
    code,
    ...(errors ? { errors } : {}),
  };
}

function isHttpError(e: unknown): e is { status: number; message: string } {
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof (e as { status?: unknown }).status === 'number' &&
    (e as { status: number }).status >= 400 &&
    (e as { status: number }).status < 600 &&
    typeof (e as { message?: unknown }).message === 'string'
  );
}

const SECRET_PARAMS = ['token', 'code'];

function pathWithoutSecrets(req: Request): string {
  const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
  return SECRET_PARAMS.reduce((masked, name) => {
    const value = req.params?.[name];
    return typeof value === 'string' && value ? masked.replace(`/${encodeURIComponent(value)}`, `/:${name}`) : masked;
  }, path);
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemDetails');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const instance = pathWithoutSecrets(req);
    const body = toProblemDetails(exception, instance);

    if (body.status >= 500) {
      this.logger.error(`${req.method} ${instance}`, describeErrorWithStack(exception));
    }
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.status(body.status).type(PROBLEM_CONTENT_TYPE).send(JSON.stringify(body));
  }
}
