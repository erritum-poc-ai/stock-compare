import { readFileSync } from 'node:fs';
import { z } from 'zod';

const intIn = (min: number, max: number, fallback: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max))
    .default(fallback);

const tokenSchema = z.string().regex(/^[A-Za-z0-9]{20,100}$/);

const envSchema = z.object({
  HOST: z
    .union([z.literal('127.0.0.1'), z.literal('::1'), z.ipv4(), z.ipv6()])
    .default('127.0.0.1'),
  PORT: intIn(1, 65_535, 3000),
  TIINGO_API_TOKEN: tokenSchema.optional(),
  TIINGO_API_TOKEN_FILE: z.string().min(1).optional(),
  // Starter allows 50 requests an hour and 1,000 a day; keep a reserve (D21).
  TIINGO_HOURLY_BUDGET: intIn(10, 50, 45),
  TIINGO_DAILY_BUDGET: intIn(10, 1000, 950),
  CORS_ALLOWED_ORIGINS: z.string().default('http://localhost:8081'),
});

export interface ApiConfig {
  host: string;
  port: number;
  tiingoToken: string | undefined;
  budget: { perHour: number; perDay: number };
  corsOrigins: string[];
}

/**
 * Parses the server environment before listening. Error messages name the
 * variable but never echo its value.
 */
export function loadConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Invalid environment variables: ${names.join(', ')}. See CONTRIBUTING.md.`);
  }
  const e = parsed.data;
  if (e.TIINGO_API_TOKEN && e.TIINGO_API_TOKEN_FILE) {
    throw new Error('Set TIINGO_API_TOKEN or TIINGO_API_TOKEN_FILE, not both.');
  }

  let tiingoToken = e.TIINGO_API_TOKEN;
  if (e.TIINGO_API_TOKEN_FILE) {
    const token = tokenSchema.safeParse(readFileSync(e.TIINGO_API_TOKEN_FILE, 'utf8').trim());
    if (!token.success) throw new Error('TIINGO_API_TOKEN_FILE does not contain a valid token.');
    tiingoToken = token.data;
  }

  const corsOrigins = e.CORS_ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of corsOrigins) {
    const url = URL.parse(origin);
    if (!url || url.origin !== origin) {
      throw new Error('CORS_ALLOWED_ORIGINS must be a comma-separated list of origins.');
    }
  }

  return {
    host: e.HOST,
    port: e.PORT,
    tiingoToken,
    budget: { perHour: e.TIINGO_HOURLY_BUDGET, perDay: e.TIINGO_DAILY_BUDGET },
    corsOrigins,
  };
}
