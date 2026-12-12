import * as z from 'zod';
import { idSchema } from '../common/ids.schema';
import { uploadStatusSchema } from '../common/sheet.schema';

export const UPLOAD_MAX_FILES = 50;
export const UPLOAD_MAX_PAGES = 500;
export const UPLOAD_FILE_FIELD = 'files';
export const UPLOAD_META_FIELD = 'meta';

export const uploadSheetsMetaSchema = z.object({
  items: z
    .array(
      z.object({
        fileName: z.string().min(1).max(255),
        scoreId: idSchema.nullable(),
        voiceId: idSchema.nullable(),
      }),
    )
    .min(1)
    .max(UPLOAD_MAX_FILES),
});
export type UploadSheetsMeta = z.infer<typeof uploadSheetsMetaSchema>;

export const uploadSheetsResponseSchema = z.object({
  items: z.array(
    z.object({
      uploadId: idSchema,
      fileName: z.string(),
      status: uploadStatusSchema,
      sheetId: idSchema.nullable(),
      pageCount: z.number().int(),
    }),
  ),
});
export type UploadSheetsResponse = z.infer<typeof uploadSheetsResponseSchema>;
