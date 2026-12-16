import * as z from 'zod';

export const UPLOAD_IMAGE_MODES = ['original', 'grayscale', 'bw'] as const;
export const uploadImageModeSchema = z.enum(UPLOAD_IMAGE_MODES);
export type UploadImageMode = z.infer<typeof uploadImageModeSchema>;

export const uploadOptionsResponseSchema = z.object({
  defaultImageMode: uploadImageModeSchema,
});
export type UploadOptionsResponse = z.infer<typeof uploadOptionsResponseSchema>;

export const replaceUploadFileResponseSchema = z.object({
  pageCount: z.number().int(),
  sizeBytes: z.number().int(),
});
export type ReplaceUploadFileResponse = z.infer<typeof replaceUploadFileResponseSchema>;
