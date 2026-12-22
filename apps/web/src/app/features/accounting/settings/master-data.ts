import { apiUrl, type CategoryDirection, type Ref, type Sphere } from '@vm-web/shared';

export type MasterDataKind = 'category' | 'area' | 'project';

export interface MasterDataItem {
  id: string;
  name: string;
  archived?: boolean;
  direction?: CategoryDirection;
  sphere?: Sphere;
  ensemble?: Ref | null;
  finished?: boolean;
}

export interface MasterDataValues {
  name: string;
  archived: boolean;
  direction?: CategoryDirection;
  sphere?: Sphere;
  ensembleId: string | null;
  finished: boolean;
}

export function saveRequest(kind: MasterDataKind, id: string | null, values: MasterDataValues): { url: string; body: object } {
  const { name, archived, direction, sphere, ensembleId, finished } = values;
  switch (kind) {
    case 'category':
      return { url: id ? apiUrl('accounting', 'updateCategory', { categoryId: id }) : apiUrl('accounting', 'createCategory'), body: { name, archived, direction, sphere } };
    case 'area':
      return { url: id ? apiUrl('accounting', 'updateArea', { areaId: id }) : apiUrl('accounting', 'createArea'), body: { name, archived } };
    case 'project':
      return { url: id ? apiUrl('accounting', 'updateProject', { projectId: id }) : apiUrl('accounting', 'createProject'), body: { name, ensembleId, finished } };
  }
}

export function valuesOf(item: MasterDataItem): MasterDataValues {
  return { name: item.name, archived: item.archived ?? false, direction: item.direction, sphere: item.sphere, ensembleId: item.ensemble?.id ?? null, finished: item.finished ?? false };
}
