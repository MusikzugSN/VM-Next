import * as z from 'zod';
import { idSchema, shortNameSchema } from '../common/ids.schema';
import { PERMISSION_ACTIONS, permissionSchema, permissionScopeSchema } from '../common/permissions.schema';
import { pageSchema, cursorQuerySchema } from '../common/pagination.schema';

export const roleListQuerySchema = cursorQuerySchema;
export const roleListItemSchema = z.object({
  id: idSchema,
  defaultKey: z.string().nullable(),
  name: z.string(),
  hasClubPermissions: z.boolean(),
  modifiedFromDefault: z.boolean(),
  assignmentCount: z.number().int(),
});
export type RoleListItem = z.infer<typeof roleListItemSchema>;
export const roleListResponseSchema = pageSchema(roleListItemSchema);
export type RoleListResponse = z.infer<typeof roleListResponseSchema>;

export const permissionCatalogResponseSchema = z.object({
  actions: z.array(z.enum(PERMISSION_ACTIONS)),
  modules: z.array(
    z.object({
      module: z.string(),
      rows: z.array(z.object({ row: z.string(), scope: permissionScopeSchema, cells: z.partialRecord(z.enum(PERMISSION_ACTIONS), permissionSchema) })),
    }),
  ),
});
export type PermissionCatalogResponse = z.infer<typeof permissionCatalogResponseSchema>;

export const roleDetailsResponseSchema = roleListItemSchema.extend({
  permissions: z.array(permissionSchema),
});
export type RoleDetailsResponse = z.infer<typeof roleDetailsResponseSchema>;

export const createRoleBodySchema = z.object({
  name: shortNameSchema,
  permissions: z.array(permissionSchema).default([]),
});
export type CreateRoleBody = z.infer<typeof createRoleBodySchema>;

export const setPermissionsBodySchema = z.object({ permissions: z.array(permissionSchema) });
export type SetPermissionsBody = z.infer<typeof setPermissionsBodySchema>;

export const resetDefaultsResponseSchema = z.object({
  reset: z.number().int(),
  recreated: z.number().int(),
});
export type ResetDefaultsResponse = z.infer<typeof resetDefaultsResponseSchema>;
