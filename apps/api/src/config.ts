import path from 'node:path';
import { z } from 'zod';

const ConfigSchema = z.object({
  PORT: z
    .string()
    .default('3000')
    .transform((v) => Number(v))
    .pipe(z.number().int().min(1).max(65535)),
  HOST: z.string().default('127.0.0.1'),
  DB_PATH: z.string().default('./data.db'),
  WEB_DIST_PATH: z
    .string()
    .optional()
    .refine((v) => v === undefined || path.isAbsolute(v), {
      message: 'WEB_DIST_PATH must be an absolute path',
    }),
});

export type Config = z.infer<typeof ConfigSchema>;

/**
 * Trim string env values; treat empty strings as missing so `.default()`
 * falls back instead of failing validation on `Number("") === 0`.
 */
function normalizeEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') {
      const trimmed = v.trim();
      if (trimmed !== '') out[k] = trimmed;
    }
  }
  return out;
}

/**
 * Pure config loader — call with any env-like object.
 * Throws ZodError on invalid input. The composition root (server.ts) decides
 * how to handle a load failure (log + exit).
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = ConfigSchema.safeParse(normalizeEnv(env));
  if (!result.success) {
    throw result.error;
  }
  return result.data;
}
