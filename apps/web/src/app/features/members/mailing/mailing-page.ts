import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  apiUrl,
  EMPTY_RECIPIENT_FILTER,
  MAIL_PLACEHOLDERS,
  MAILING_LIMITS,
  mailHistoryResponseSchema,
  mailingFilterOptionsResponseSchema,
  mailTemplatesResponseSchema,
  recipientListsResponseSchema,
  resolvedRecipientsResponseSchema,
  sendMailResponseSchema,
  testMailResponseSchema,
  type MailTemplatesResponse,
  type RecipientFilter,
  type RecipientListsResponse,
  type ResolvedRecipientsResponse,
} from '@vm-web/shared';
import { VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, VmTextarea } from '@vm-web/ui';
import { firstValueFrom, of } from 'rxjs';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { saveBlob } from '../../../core/util/save-blob';
import { NameDialog } from '../../../shared/ui/name-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';
import { RecipientFilterForm } from './recipient-filter';

@Component({
  selector: 'vm-mailing-page',
  imports: [TranslocoPipe, DatePipe, VmBadge, VmButton, VmCard, VmCheckbox, VmField, VmFieldLabel, VmInput, VmSelect, VmTable, VmTextarea, NameDialog, PageProblem, RecipientFilterForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mailing-page.html',
})
export class MailingPage {
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);

  protected readonly max = MAILING_LIMITS;
  protected readonly placeholders = MAIL_PLACEHOLDERS.map((p) => `{${p}}`).join(', ');

  protected readonly options = rxResource({ stream: () => this.api.get(apiUrl('mailing', 'filterOptions'), mailingFilterOptionsResponseSchema) });
  protected readonly canSend = computed(() => this.options.value()?.canSend ?? false);
  private readonly listsResource = rxResource({ stream: () => this.api.get(apiUrl('mailing', 'lists'), recipientListsResponseSchema) });
  private readonly savedLists = signal<RecipientListsResponse | null>(null);
  protected readonly lists = computed(() => this.savedLists() ?? this.listsResource.value() ?? { items: [] });
  private readonly templatesResource = rxResource({
    params: () => (this.canSend() ? true : null),
    stream: ({ params }) => (params ? this.api.get(apiUrl('mailing', 'templates'), mailTemplatesResponseSchema) : of(null)),
  });
  private readonly savedTemplates = signal<MailTemplatesResponse | null>(null);
  protected readonly templates = computed(() => this.savedTemplates() ?? this.templatesResource.value() ?? { items: [] });
  protected readonly history = rxResource({
    params: () => (this.canSend() ? true : null),
    stream: ({ params }) => (params ? this.api.get(apiUrl('mailing', 'history'), mailHistoryResponseSchema) : of(null)),
  });

  protected readonly filter = signal<RecipientFilter>(EMPTY_RECIPIENT_FILTER);
  protected readonly listId = signal<string | null>(null);
  protected readonly necessary = signal(false);
  private readonly result = signal<{ filter: RecipientFilter; necessary: boolean; value: ResolvedRecipientsResponse } | null>(null);
  protected readonly resolved = computed(() => {
    const r = this.result();
    return r && r.filter === this.filter() && r.necessary === this.necessary() ? r.value : null;
  });
  protected readonly resolving = signal(false);
  protected readonly exporting = signal(false);
  protected readonly savingList = signal(false);

  protected readonly templateId = signal<string | null>(null);
  protected readonly subject = signal('');
  protected readonly body = signal('');
  protected readonly sending = signal(false);
  protected readonly testing = signal(false);
  protected readonly savingTemplate = signal(false);
  protected readonly canCompose = computed(() => !!this.subject().trim() && !!this.body().trim());
  protected readonly selectedList = computed(() => this.lists().items.find((l) => l.id === this.listId()) ?? null);
  protected readonly selectedTemplate = computed(() => this.templates().items.find((t) => t.id === this.templateId()) ?? null);

  protected chooseList(id: string): void {
    const list = this.lists().items.find((l) => l.id === id) ?? null;
    this.listId.set(list?.id ?? null);
    this.filter.set(list ? list.filter : EMPTY_RECIPIENT_FILTER);
  }

  protected chooseTemplate(id: string): void {
    const template = this.templates().items.find((t) => t.id === id) ?? null;
    this.templateId.set(template?.id ?? null);
    if (!template) return;
    this.subject.set(template.subject);
    this.body.set(template.body);
    this.necessary.set(template.necessary);
  }

  protected async resolve(): Promise<void> {
    const filter = this.filter();
    const necessary = this.necessary();
    const result = await this.actions.runOnce(() => this.api.post(apiUrl('mailing', 'resolve'), { filter, necessary }, resolvedRecipientsResponseSchema), { busy: this.resolving });
    if (result) this.result.set({ filter, necessary, value: result.value });
  }

  protected async copyAddresses(): Promise<void> {
    const addresses = this.resolved()?.recipients.map((r) => r.email) ?? [];
    await this.actions.run(() => navigator.clipboard.writeText(addresses.join('; ')), { success: { key: 'members.mailing.recipients.copied', params: { count: addresses.length } } });
  }

  protected async exportXlsx(): Promise<void> {
    await this.actions.run(
      async () => {
        const blob = await firstValueFrom(this.api.postBlob(apiUrl('mailing', 'exportRecipients'), { filter: this.filter(), necessary: this.necessary() }));
        saveBlob(blob, 'empfaenger.xlsx');
      },
      { busy: this.exporting },
    );
  }

  protected readonly saveList = async (name: string): Promise<boolean> => {
    const result = await this.actions.runOnce(() => this.api.post(apiUrl('mailing', 'saveList'), { name, filter: this.filter() }, recipientListsResponseSchema), {
      success: { key: 'members.mailing.lists.saved' },
    });
    if (!result) return false;
    this.savedLists.set(result.value);
    this.listId.set(result.value.items.find((l) => l.name.toLowerCase() === name.toLowerCase())?.id ?? null);
    return true;
  };

  protected async deleteList(): Promise<void> {
    const list = this.selectedList();
    if (!list) return;
    const result = await this.confirm.confirmedDelete('members.mailing.lists.deleteTitle', 'members.mailing.lists.deleteText', { name: list.name }, () =>
      this.api.post(apiUrl('mailing', 'deleteList', { listId: list.id }), {}, recipientListsResponseSchema),
    );
    if (!result) return;
    this.savedLists.set(result.value);
    this.listId.set(null);
  }

  protected readonly saveTemplate = async (name: string): Promise<boolean> => {
    const existing = this.templates().items.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const result = await this.actions.runOnce(
      () => this.api.post(apiUrl('mailing', 'saveTemplate'), { id: existing?.id ?? null, name, subject: this.subject(), body: this.body(), necessary: this.necessary() }, mailTemplatesResponseSchema),
      { success: { key: 'members.mailing.templates.saved' } },
    );
    if (!result) return false;
    this.savedTemplates.set(result.value);
    this.templateId.set(result.value.items.find((t) => t.name.toLowerCase() === name.toLowerCase())?.id ?? null);
    return true;
  };

  protected async deleteTemplate(): Promise<void> {
    const template = this.selectedTemplate();
    if (!template) return;
    const result = await this.confirm.confirmedDelete('members.mailing.templates.deleteTitle', 'members.mailing.templates.deleteText', { name: template.name }, () =>
      this.api.post(apiUrl('mailing', 'deleteTemplate', { templateId: template.id }), {}, mailTemplatesResponseSchema),
    );
    if (!result) return;
    this.savedTemplates.set(result.value);
    this.templateId.set(null);
  }

  protected async sendTest(): Promise<void> {
    const result = await this.actions.runOnce(() => this.api.post(apiUrl('mailing', 'test'), { subject: this.subject(), body: this.body(), necessary: this.necessary() }, testMailResponseSchema), { busy: this.testing });
    if (result) this.actions.notify('members.mailing.message.testSent', { email: result.value.sentTo });
  }

  protected async send(): Promise<void> {
    const count = this.resolved()?.recipients.length ?? 0;
    if (!count || !(await this.confirm.confirm('members.mailing.message.confirmTitle', 'members.mailing.message.confirmText', { count, subject: this.subject() }, 'members.mailing.message.send'))) return;
    const result = await this.actions.runOnce(
      () => this.api.post(apiUrl('mailing', 'send'), { filter: this.filter(), listId: this.listId(), subject: this.subject(), body: this.body(), necessary: this.necessary() }, sendMailResponseSchema),
      { busy: this.sending },
    );
    if (!result) return;
    this.actions.notify('members.mailing.message.queued', { count: result.value.recipients });
    this.history.reload();
  }
}
