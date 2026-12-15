import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@vm-web/shared';
import type { Request } from 'express';
import type { AccessContext } from './access-context';
import type { AccessUser } from './access.repository';
import type { SessionData } from './session.store';

export const PUBLIC_KEY = 'vmweb:public';
export const PERMISSION_KEY = 'vmweb:permission';

export interface PublicOptions {
  reportBlocked?: boolean;
}

export const Public = (options: PublicOptions = {}) => SetMetadata(PUBLIC_KEY, options);

export type EnsembleSource =
  | `param:${string}`
  | `body:${string}`
  | `query:${string}`
  | { resolver: EnsembleResolverToken; from: `param:${string}` | `body:${string}` | `query:${string}` };

type EnsembleResolverToken = string;

export type MemberSource = `param:${string}` | `body:${string}` | `query:${string}`;

export interface PermissionRequirement {
  anyOf: Permission[];
  ensembleFrom?: EnsembleSource;
  memberFrom?: MemberSource;
}

export const RequirePermission = (
  permission: Permission | Permission[],
  options: { ensembleFrom?: EnsembleSource; memberFrom?: MemberSource } = {},
) =>
  SetMetadata(PERMISSION_KEY, {
    anyOf: Array.isArray(permission) ? permission : [permission],
    ensembleFrom: options.ensembleFrom,
    memberFrom: options.memberFrom,
  } satisfies PermissionRequirement);

export const ADMIN_KEY = 'vmweb:admin-only';

export const RequireAdmin = () => SetMetadata(ADMIN_KEY, true);

export const MEMBER_KEY = 'vmweb:member-only';

export const RequireMember = () => SetMetadata(MEMBER_KEY, true);

export const PRINT_TOKEN_KEY = 'vmweb:print-token';

export const RequirePrintToken = () => SetMetadata(PRINT_TOKEN_KEY, true);

export interface RequestAuth {
  sessionId: string;
  session: SessionData;
  user: AccessUser;
  access: AccessContext;
}

export type AuthenticatedRequest = Request & { vmweb?: RequestAuth };

const fromAuth = <T>(name: string, select: (auth: RequestAuth) => T) =>
  createParamDecorator((_: unknown, ctx: ExecutionContext): T => {
    const auth = ctx.switchToHttp().getRequest<AuthenticatedRequest>().vmweb;
    if (!auth) throw new Error(`${name} used on a route without session`);
    return select(auth);
  });

export const CurrentAccess = fromAuth<AccessContext>('CurrentAccess', (auth) => auth.access);

export const CurrentUser = fromAuth<AccessUser>('CurrentUser', (auth) => auth.user);

export const CurrentSessionId = fromAuth<string>('CurrentSessionId', (auth) => auth.sessionId);
