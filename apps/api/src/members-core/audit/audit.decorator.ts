import { SetMetadata } from '@nestjs/common';

export type AuditKind = 'read' | 'change' | 'export' | 'mail';

export interface AuditSpec {
  kind: AuditKind;
  block: string;
  memberParam: string;
}

export const AUDIT_KEY = 'vmweb:audit';

export const Audit = (kind: AuditKind, block: string, options: { memberParam?: string } = {}) =>
  SetMetadata(AUDIT_KEY, { kind, block, memberParam: options.memberParam ?? 'id' } satisfies AuditSpec);
