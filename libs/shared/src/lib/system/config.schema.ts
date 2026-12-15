import * as z from 'zod';
import { ensembleOptionSchema } from '../common/ensemble-options.schema';
import { idSchema, refSchema } from '../common/ids.schema';
import { uploadImageModeSchema } from '../uploads/image-mode.schema';

export const configWarningSchema = z.enum(['default-role-has-club-permissions']);
export type ConfigWarning = z.infer<typeof configWarningSchema>;

export const configResponseSchema = z.object({
  club: z.object({
    clubName: z.string(),
    loginAutoRedirect: z.boolean(),
    logoUrl: z.string().nullable(),
    loginBanner: z.string().nullable(),
  }),
  defaults: z.object({
    defaultEnsemble: refSchema.nullable(),
    defaultRole: refSchema.nullable(),
  }),
  print: z.object({
    browserPrintPageLimit: z.number().int(),
    publicBaseUrl: z.url().nullable(),
  }),
  uploads: z.object({
    defaultImageMode: uploadImageModeSchema,
  }),
  warnings: z.array(configWarningSchema),
});
export type ConfigResponse = z.infer<typeof configResponseSchema>;

export const configDefaultOptionsResponseSchema = z.object({
  ensembles: z.array(ensembleOptionSchema),
  roles: z.array(refSchema.extend({ hasClubPermissions: z.boolean() })),
});
export type ConfigDefaultOptionsResponse = z.infer<typeof configDefaultOptionsResponseSchema>;

export const updateClubBodySchema = z.object({
  clubName: z.string().trim().min(1).max(100),
  loginBanner: z.string().trim().max(2000).nullable(),
  loginAutoRedirect: z.boolean(),
});
export type UpdateClubBody = z.infer<typeof updateClubBodySchema>;

export const updateDefaultsBodySchema = z.object({
  defaultEnsembleId: idSchema.nullable(),
  defaultRoleId: idSchema.nullable(),
});
export type UpdateDefaultsBody = z.infer<typeof updateDefaultsBodySchema>;

export const updatePrintBodySchema = z.object({
  browserPrintPageLimit: z.number().int().min(1).max(500),
  publicBaseUrl: z.url().max(500).nullable(),
});
export type UpdatePrintBody = z.infer<typeof updatePrintBodySchema>;

export const updateUploadsBodySchema = z.object({
  defaultImageMode: uploadImageModeSchema,
});
export type UpdateUploadsBody = z.infer<typeof updateUploadsBodySchema>;

