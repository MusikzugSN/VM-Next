import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { diffFields, type FieldChange } from '../field-diff';

export interface RecordedChange extends FieldChange {
  memberId?: string | null;
}

@Injectable()
export class AuditRecorder {
  private readonly storage = new AsyncLocalStorage<RecordedChange[]>();

  run<T>(changes: RecordedChange[], fn: () => T): T {
    return this.storage.run(changes, fn);
  }

  change(change: RecordedChange): void {
    const changes = this.storage.getStore();
    if (!changes) throw new Error('AuditRecorder.change outside of an @Audit handler');
    changes.push(change);
  }

  diff(before: Readonly<Record<string, unknown>> | null, after: Readonly<Record<string, unknown>> | null, options: { prefix?: string; memberId?: string | null } = {}): void {
    for (const change of diffFields(before, after)) {
      this.change({ ...change, field: options.prefix ? `${options.prefix}.${change.field}` : change.field, memberId: options.memberId });
    }
  }
}
