import * as z from 'zod';

export const logoutResponseSchema = z.object({ redirect: z.string().min(1) });
export type LogoutResponse = z.infer<typeof logoutResponseSchema>;
