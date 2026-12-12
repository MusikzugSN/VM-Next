import * as z from 'zod';
import { queryArray } from '../common/ids.schema';
import { voiceRefSchema } from '../common/voice.schema';

export const voiceSuggestionsQuerySchema = z.object({
  fileName: queryArray(z.string().min(1).max(255), 50).pipe(z.array(z.string()).min(1)),
});
export type VoiceSuggestionsQuery = z.infer<typeof voiceSuggestionsQuerySchema>;

export const voiceSuggestionsResponseSchema = z.object({
  items: z.array(
    z.object({
      fileName: z.string(),
      voice: voiceRefSchema.nullable(),
    }),
  ),
});
export type VoiceSuggestionsResponse = z.infer<typeof voiceSuggestionsResponseSchema>;
