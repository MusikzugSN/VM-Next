import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideTriangleAlert } from '@ng-icons/lucide';
import { ALL_PERMISSIONS, APP_ROUTES, apiUrl, permissionCatalogResponseSchema, permissionScope, roleDetailsResponseSchema, withImpliedPermissions, type Permission } from '@vm-web/shared';

import { VmButton, VmCard, VmCheckbox, VmTable } from '@vm-web/ui';

import { ActionRunner, ConfirmService } from '../../../core/actions/action-runner';
import { ApiClient } from '../../../core/api/api-client';
import { SessionStore } from '../../../core/auth/session.store';
import { PluralPipe } from '../../../core/i18n/plural.pipe';
import { NameDialog } from '../../../shared/ui/name-dialog';
import { PageProblem } from '../../../shared/ui/page-problem';
import { withDependencies } from './permission-dependencies';
import { usePageName } from '../../../core/layout/page';
import { sameMembers } from '../../../core/util/sets';
import { valueOr } from '../../../core/util/resource-value';

@Component({
  selector: 'vm-system-role-page',
  imports: [VmTable, VmCheckbox, VmCard, RouterLink, NgIcon, TranslocoPipe, PluralPipe, VmButton, NameDialog, PageProblem],
  viewProviders: [provideIcons({ lucideTriangleAlert })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './role-page.html',
})
export class RolePage {
  private readonly pageName = usePageName(() => this.role()?.name);
  private readonly api = inject(ApiClient);
  private readonly actions = inject(ActionRunner);
  private readonly confirm = inject(ConfirmService);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  readonly roleId = input.required<string>();

  protected readonly listPath = APP_ROUTES.system.roles;
  protected readonly canEdit = computed(() => this.session.can('role.edit'));
  protected readonly canDelete = computed(() => this.session.can('role.delete'));
  protected readonly renaming = signal(false);
  protected readonly saving = signal(false);

  protected readonly details = rxResource({
    params: () => this.roleId(),
    stream: ({ params }) => this.api.get(apiUrl('system', 'roleDetails', { roleId: params }), roleDetailsResponseSchema),
  });
  protected readonly catalog = rxResource({
    stream: () => this.api.get(apiUrl('system', 'permissionCatalog'), permissionCatalogResponseSchema),
  });
  protected readonly role = computed(() => valueOr(this.details, null));

  protected readonly selected = signal<ReadonlySet<Permission>>(new Set());
  protected readonly dirty = computed(() => {
    const saved = new Set(withImpliedPermissions(this.role()?.permissions ?? []));
    const chosen = this.selected();
    return !sameMembers(saved, chosen);
  });
  protected readonly grantsEverything = computed(() => this.selected().size === ALL_PERMISSIONS.length);
  protected readonly grantsClub = computed(() => [...this.selected()].some((p) => permissionScope(p) === 'club'));

  constructor() {
    effect(() => {
      const role = this.role();
      if (role) untracked(() => this.selected.set(new Set(withImpliedPermissions(role.permissions))));
    });
  }

  protected toggle(permission: Permission, on: boolean): void {
    this.selected.update((current) => withDependencies(current, permission, on));
  }

  protected async save(): Promise<void> {
    const done = await this.actions.runOnce(
      () => this.api.postVoid(apiUrl('system', 'setPermissions', { roleId: this.roleId() }), { permissions: [...this.selected()] }),
      { busy: this.saving, success: { key: 'system.role.saved' } },
    );
    if (done) this.changed();
  }

  protected readonly rename = async (name: string): Promise<boolean> => {
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'renameRole', { roleId: this.roleId() }), { name }), {
      success: { key: 'system.role.renamed', params: { name } },
    });
    if (done) this.details.reload();
    return !!done;
  };

  protected async reset(): Promise<void> {
    const name = this.role()?.name ?? '';
    if (!(await this.confirm.confirm('system.role.resetTitle', 'system.role.resetText', { name }, 'system.roles.resetOk'))) return;
    const done = await this.actions.runOnce(() => this.api.postVoid(apiUrl('system', 'resetRole', { roleId: this.roleId() })), {
      success: { key: 'system.role.resetDone', params: { name } },
    });
    if (done) this.changed();
  }

  protected async remove(): Promise<void> {
    const role = this.role();
    if (!role) return;
    const done = await this.confirm.confirmedDelete('system.role.deleteTitle', 'system.role.deleteText', { name: role.name }, () => this.api.postVoid(apiUrl('system', 'deleteRole', { roleId: this.roleId() })), {
      success: { key: 'system.role.deleted', params: { name: role.name } },
    });
    if (done) void this.router.navigateByUrl(this.listPath);
  }

  private changed(): void {
    this.details.reload();
    void this.session.reload();
  }
}
