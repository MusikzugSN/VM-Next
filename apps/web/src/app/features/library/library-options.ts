import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  apiUrl,
  fieldDefinitionsResponseSchema,
  folderListResponseSchema,
  PAGE_LIMIT_MAX,
  scoreEnsembleOptionsResponseSchema,
  scoreTagOptionsResponseSchema,
} from '@vm-web/shared';

import { ApiClient } from '../../core/api/api-client';
import { SessionStore } from '../../core/auth/session.store';
import { selectOr } from '../../core/util/resource-value';

@Injectable()
export class LibraryOptions {
  private readonly api = inject(ApiClient);
  private readonly session = inject(SessionStore);

  private readonly fieldsResource = rxResource({
    stream: () => this.api.get(apiUrl('scores', 'fieldDefinitions'), fieldDefinitionsResponseSchema),
  });
  private readonly tagsResource = rxResource({
    stream: () => this.api.get(apiUrl('scores', 'tagOptions'), scoreTagOptionsResponseSchema),
  });
  private readonly ensemblesResource = rxResource({
    stream: () => this.api.get(apiUrl('scores', 'ensembleOptions'), scoreEnsembleOptionsResponseSchema),
  });

  private readonly foldersResource = rxResource({
    stream: () => this.api.get(apiUrl('folders', 'folderList'), folderListResponseSchema, { limit: PAGE_LIMIT_MAX }),
  });

  readonly fields = computed(() => selectOr(this.fieldsResource, (v) => v.items, []));
  readonly fieldsLoaded = computed(() => this.fieldsResource.hasValue());
  readonly tags = computed(() => selectOr(this.tagsResource, (v) => v.items, []));
  readonly folders = computed(() => selectOr(this.foldersResource, (v) => v.items, []));
  readonly ensembles = computed(() => selectOr(this.ensemblesResource, (v) => v.items, []));
  readonly defaultEnsembleId = computed(() =>
    selectOr(this.ensemblesResource, (v) => v.defaultEnsembleId, null),
  );
  readonly canCreateField = computed(() => this.session.can('score.edit') || this.session.can('config.edit'));

  reloadFields(): void {
    this.fieldsResource.reload();
  }

  reloadTags(): void {
    this.tagsResource.reload();
  }
}
