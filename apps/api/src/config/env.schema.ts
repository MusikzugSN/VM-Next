import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const positiveInt = z.coerce.number().int().positive();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: positiveInt.default(3000),
  TRUST_PROXY: booleanString.default(false),
  LOG_LEVEL: z.enum(['error', 'warn', 'log', 'debug', 'verbose']).default('log'),
  LOG_FORMAT: z.enum(['text', 'json']).default('text'),
  APP_TIMEZONE: z
    .string()
    .default('Europe/Berlin')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'unknown IANA time zone'),

  PUBLIC_BASE_URL: z.url(),

  DATABASE_URL: z
    .string()
    .regex(/^mysql:\/\//, 'must be a mysql:// URL')
    .refine((url) => URL.canParse(url), 'is no valid URL; percent-encode special characters like / # ? in the password'),
  DB_MIGRATE_ON_START: booleanString.default(true),

  FILE_STORAGE_PATH: z.string().min(1),
  UPLOAD_MAX_FILE_MB: positiveInt.default(50),

  OIDC_ISSUER_URL: z.url(),
  OIDC_CLIENT_ID: z.string().min(1),
  OIDC_CLIENT_SECRET: z.string().min(1).optional(),
  OIDC_SCOPES: z.string().default('openid profile email'),
  IDP_KIND: z.enum(['keycloak', 'authentik', 'pocket-id', 'other']).default('other'),
  IDP_ADMIN_URL: z.url().optional(),

  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: positiveInt.default(587),
  SMTP_SECURITY: z.enum(['tls', 'starttls', 'none']).default('starttls'),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  MAIL_FROM: z.string().min(3).optional(),

  SESSION_IDLE_TTL_DAYS: positiveInt.default(14),
  SESSION_ABSOLUTE_TTL_DAYS: positiveInt.default(90),

  APP_VERSION: z.string().default('dev'),
  APP_REVISION: z.string().default('unknown'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const withoutEmpty = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== ''));
  const result = envSchema.safeParse(withoutEmpty);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}
