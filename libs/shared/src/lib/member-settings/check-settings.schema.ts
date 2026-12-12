import * as z from 'zod';
import { monthDaySchema } from './statute.schema';

export const DEFAULT_YEAR_END_CHECK_FROM = '10-01';

export const checkSettingsSchema = z.object({ yearEndCheckFrom: monthDaySchema });
export type CheckSettings = z.infer<typeof checkSettingsSchema>;
