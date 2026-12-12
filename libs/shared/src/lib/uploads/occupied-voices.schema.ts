import * as z from 'zod';
import { idSchema, queryArray } from '../common/ids.schema';
import { UPLOAD_MAX_FILES } from './upload-sheets.schema';

export const occupiedVoicesQuerySchema = z.object({
  scoreId: queryArray(idSchema, UPLOAD_MAX_FILES).pipe(z.array(idSchema).min(1)),
});
export type OccupiedVoicesQuery = z.infer<typeof occupiedVoicesQuerySchema>;

export const occupiedVoicesResponseSchema = z.object({
  items: z.array(z.object({ scoreId: idSchema, voiceId: idSchema })),
});
export type OccupiedVoicesResponse = z.infer<typeof occupiedVoicesResponseSchema>;
