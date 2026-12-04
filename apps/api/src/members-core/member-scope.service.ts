import { Inject, Injectable } from '@nestjs/common';
import type { AnyColumn, SQL } from 'drizzle-orm';
import type { Permission } from '@vm-web/shared';
import type { AccessContext } from '../access/access-context';
import { todayIn } from '../common/time/today';
import { AppConfig } from '../config/app-config.service';
import { memberScopeOf, visibleMemberCondition, type MemberScope } from './member-scope';

@Injectable()
export class MemberScopeService {
  constructor(@Inject(AppConfig) private readonly config: AppConfig) {}

  today(): string {
    return todayIn(this.config.get('APP_TIMEZONE'));
  }

  dayOf(at: Date): string {
    return todayIn(this.config.get('APP_TIMEZONE'), at);
  }

  scope(access: AccessContext, permission: Permission, ...also: readonly Permission[]): MemberScope {
    return memberScopeOf(access, permission, ...also);
  }

  condition(access: AccessContext, permission: Permission, memberId: AnyColumn, ...also: readonly Permission[]): SQL {
    return visibleMemberCondition(this.scope(access, permission, ...also), memberId, this.today());
  }
}
