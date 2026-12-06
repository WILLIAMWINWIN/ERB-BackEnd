import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8888),
    MONGODB_URI: z.string().min(1).default('mongodb://localhost:27017'),
    DB_NAME: z.string().min(1).default('PhotoShareShare'),
    SESSION_SECRET: z.string().min(16).default('dev-only-session-secret-change-in-prod'),
    CSRF_SECRET: z.string().min(16).default('dev-only-csrf-secret-change-in-prod-32'),
    TRUST_PROXY: booleanString,
    MAX_FILE_SIZE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(50 * 1024 * 1024)
      .default(15 * 1024 * 1024),
    DATA_DIR: z.string().min(1).default('./data'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      if (val.SESSION_SECRET.length < 32 || val.SESSION_SECRET.startsWith('dev-only')) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_SECRET'],
          message: 'SESSION_SECRET must be at least 32 characters in production',
        });
      }
      if (val.CSRF_SECRET.length < 32 || val.CSRF_SECRET.startsWith('dev-only')) {
        ctx.addIssue({
          code: 'custom',
          path: ['CSRF_SECRET'],
          message: 'CSRF_SECRET must be at least 32 characters in production',
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema> & {
  DATA_DIR_ABS: string;
};

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.parse(raw);
  return {
    ...parsed,
    DATA_DIR_ABS: path.resolve(process.cwd(), parsed.DATA_DIR),
  };
}

export const env: AppEnv = loadEnv();
