import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { APP_ROUTES, apiUrl, appPath, AUDIT_KINDS, auditFilterOptionsResponseSchema, auditListResponseSchema, type AuditEntry } from '@vm-web/shared';
import { VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, VmTable } from '@vm-web/ui';
import { firstValueFrom } from 'rxjs';

import { ActionRunner } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SectionProblem } from '../../../shared/ui/section-problem';
import { FocusNewItems } from '../../../shared/ui/focus-new-items';
import { DownloadMenu } from '../../../shared/ui/download-menu';

type Kind = (typeof AUDIT_KINDS)[number];
const PAGE = 50;

@Component({
  selector: 'vm-audit-log',
  imports: [DownloadMenu, FocusNewItems, TranslocoPipe, DatePipe, RouterLink, VmButton, VmCard, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, SectionProblem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './audit-log.html',
})
export class AuditLog {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);

  readonly memberId = input<string | null>(null);

  protected readonly kinds = AUDIT_KINDS;
  protected readonly kind = signal<Kind | ''>('');
  protected readonly userId = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly options = rxResource({ stream: () => this.api.get(apiUrl('audit', 'filterOptions'), auditFilterOptionsResponseSchema) });
  protected readonly users = computed(() => (this.options.hasValue() ? this.options.value().users : []));
  protected readonly retentionMonths = computed(() => (this.options.hasValue() ? this.options.value().retentionMonths : null));
  private readonly query = computed(() => ({
    limit: PAGE,
    ...(this.kind() ? { kind: this.kind() } : {}),
    ...(this.userId() ? { userId: this.userId() } : {}),
    ...(this.from() ? { from: this.from() } : {}),
    ...(this.to() ? { to: this.to() } : {}),
  }));
  protected readonly page = rxResource({
    params: () => ({ memberId: this.memberId(), query: this.query() }),
    stream: ({ params }) => this.api.get(this.listUrl(params.memberId), auditListResponseSchema, params.query),
  });
  protected readonly more = signal<AuditEntry[]>([]);
  protected readonly nextCursor = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly entries = computed(() => [...(this.page.hasValue() ? this.page.value().items : []), ...this.more()]);
  protected readonly exportUrl = computed(() => {
    const params = new URLSearchParams(Object.entries(this.query()).filter(([key]) => key !== 'limit').map(([key, value]) => [key, String(value)]));
    const search = params.toString();
    return `${apiUrl('audit', 'export')}${search ? `?${search}` : ''}`;
  });

  constructor() {
    effect(() => {
      const value = this.page.hasValue() ? this.page.value() : null;
      this.more.set([]);
      this.nextCursor.set(value?.nextCursor ?? null);
    });
  }

  protected memberPath(id: string): string {
    return appPath(APP_ROUTES.members.member, { memberId: id });
  }

  protected value(entry: AuditEntry): string {
    if (entry.oldValue === null && entry.newValue === null) return '';
    return `${entry.oldValue ?? '–'} → ${entry.newValue ?? '–'}`;
  }

  protected reset(): void {
    this.kind.set('');
    this.userId.set('');
    this.from.set('');
    this.to.set('');
  }

  protected async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (!cursor || this.loading()) return;
    const done = await this.actions.run(() => firstValueFrom(this.api.get(this.listUrl(this.memberId()), auditListResponseSchema, { ...this.query(), cursor })), { busy: this.loading });
    if (!done) return;
    this.more.update((items) => [...items, ...done.value.items]);
    this.nextCursor.set(done.value.nextCursor);
  }

  private listUrl(memberId: string | null): string {
    return memberId ? apiUrl('members', 'audit', { memberId }) : apiUrl('audit', 'entries');
  }
}
