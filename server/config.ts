// Runtime configuration. Everything comes from environment variables and is validated at start-up;
// the server refuses to run in production with unsafe or missing settings instead of guessing.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** What receipts say about the seller until the operator sets MERCHANT_NAME and MERCHANT_ADDRESS. */
export const DEFAULT_MERCHANT_NAME = 'Your business name';
export const DEFAULT_MERCHANT_ADDRESS = 'Your registered address';

/** The settings that still hold the placeholder text, so Administration and the start-up log can say so. */
export function sellerDetailsMissing(m: { name: string; address: string }): string[] {
  const missing: string[] = [];
  if (m.name.trim() === DEFAULT_MERCHANT_NAME) missing.push('MERCHANT_NAME');
  if (m.address.trim() === DEFAULT_MERCHANT_ADDRESS) missing.push('MERCHANT_ADDRESS');
  return missing;
}

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? def : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  PUBLIC_BASE_URL: z.string().url().optional(),
  /** Automatically injected by Railway when a public domain is attached. */
  RAILWAY_PUBLIC_DOMAIN: z.string().optional(),
  DATA_DIR: z.string().default('./data'),
  SESSION_SECRET: z.string().optional(),
  TRUST_PROXY: bool(false),
  /** When true, every illustration, template and animation collection is free for everyone. */
  ALL_FREE: bool(false),
  PAYMENTS_PROVIDER: z.enum(['none', 'simulator', 'razorpay']).optional(),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  RAZORPAY_ACCOUNT_ID: z.string().optional(),
  /** tests only: points the adapter at a local test double. Refused in production. */
  RAZORPAY_API_BASE: z.string().url().optional(),
  MERCHANT_NAME: z.string().default(DEFAULT_MERCHANT_NAME),
  MERCHANT_ADDRESS: z.string().default(DEFAULT_MERCHANT_ADDRESS),
  MERCHANT_TAX_ID: z.string().default(''),
  UPLOAD_MAX_BYTES: z.coerce.number().int().min(100_000).max(50_000_000).default(10_000_000),
  MAX_MEDIA_PER_PRINCIPAL: z.coerce.number().int().min(1).max(5000).default(200),
  RENDER_ENABLED: bool(true),
  FFMPEG_PATH: z.string().default('ffmpeg'),
  /** used to check each finished video; defaults to the ffprobe that sits next to ffmpeg */
  FFPROBE_PATH: z.string().optional(),
  CHROMIUM_PATH: z.string().optional(),
  RENDER_RETENTION_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  LOG_LEVEL: z.enum(['silent', 'error', 'info', 'debug']).default('info'),
});

export interface Config {
  env: 'development' | 'test' | 'production';
  isProd: boolean;
  host: string;
  port: number;
  baseUrl: string;
  secureCookies: boolean;
  dataDir: string;
  dbPath: string;
  mediaDir: string;
  rendersDir: string;
  previewsDir: string;
  secret: string;
  trustProxy: boolean;
  allFree: boolean;
  payments: {
    provider: 'none' | 'simulator' | 'razorpay';
    razorpay: { keyId: string; keySecret: string; webhookSecret: string; accountId: string; apiBase: string | undefined } | null;
  };
  merchant: { name: string; address: string; taxId: string };
  uploadMaxBytes: number;
  maxMediaPerPrincipal: number;
  render: { enabled: boolean; ffmpeg: string; ffprobe: string; chromiumPath: string | undefined; retentionHours: number };
  logLevel: 'silent' | 'error' | 'info' | 'debug';
  publicDir: string;
  contentDir: string;
}

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Record<keyof z.infer<typeof schema>, string>> = {}): Config {
  // A blank value (`FFPROBE_PATH=` copied from .env.example) means "not set", never an empty setting.
  const given = Object.fromEntries(Object.entries({ ...env, ...overrides }).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const parsed = schema.safeParse(given);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new ConfigError(`Invalid configuration:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  const isProd = e.NODE_ENV === 'production';
  const dataDir = resolve(ROOT, e.DATA_DIR);
  mkdirSync(dataDir, { recursive: true });

  // --- secrets --------------------------------------------------------------------------
  let secret = e.SESSION_SECRET ?? '';
  if (isProd) {
    if (secret.length < 32) throw new ConfigError('SESSION_SECRET must be set to a random string of at least 32 characters in production.');
  } else if (secret.length < 32) {
    // development convenience only: a stable random secret kept next to the dev database
    const file = join(dataDir, '.dev-secret');
    if (existsSync(file)) secret = readFileSync(file, 'utf8').trim();
    if (secret.length < 32) {
      secret = randomBytes(32).toString('base64url');
      writeFileSync(file, secret, { mode: 0o600 });
    }
  }

  // --- base URL ------------------------------------------------------------------------------
  const rawBaseUrl = e.PUBLIC_BASE_URL ?? (e.RAILWAY_PUBLIC_DOMAIN ? `https://${e.RAILWAY_PUBLIC_DOMAIN.replace(/^https?:\/\//i, '')}` : undefined);
  const baseUrl = (rawBaseUrl ?? `http://localhost:${e.PORT || 3000}`).replace(/\/+$/, '');
  if (isProd) {
    if (!rawBaseUrl) throw new ConfigError('PUBLIC_BASE_URL is required in production (for share links, QR codes and payment redirects).');
    if (!baseUrl.startsWith('https://')) throw new ConfigError('PUBLIC_BASE_URL must use https:// in production.');
  }

  // --- payments --------------------------------------------------------------------------------
  const provider = e.PAYMENTS_PROVIDER ?? (isProd ? 'none' : 'simulator');
  if (provider === 'simulator' && isProd) {
    throw new ConfigError('The payment simulator can never run in production. Set PAYMENTS_PROVIDER to "razorpay" (once configured) or "none".');
  }
  let razorpay: Config['payments']['razorpay'] = null;
  if (provider === 'razorpay') {
    const missing = (['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'] as const).filter((k) => !e[k]);
    if (missing.length) throw new ConfigError(`PAYMENTS_PROVIDER=razorpay needs ${missing.join(', ')}. Nothing is simulated when credentials are missing.`);
    if (isProd && e.RAZORPAY_API_BASE) throw new ConfigError('RAZORPAY_API_BASE exists only for tests and cannot be set in production.');
    if (isProd && !e.RAZORPAY_KEY_ID?.startsWith('rzp_live_')) {
      // not fatal for test-mode rehearsals on a staging host, but never silent
      console.warn('[config] PAYMENTS_PROVIDER=razorpay in production without a live key (rzp_live_...). Payments will run in Razorpay test mode.');
    }
    razorpay = {
      keyId: e.RAZORPAY_KEY_ID as string,
      keySecret: e.RAZORPAY_KEY_SECRET as string,
      webhookSecret: e.RAZORPAY_WEBHOOK_SECRET as string,
      accountId: e.RAZORPAY_ACCOUNT_ID ?? '',
      apiBase: e.RAZORPAY_API_BASE,
    };
  }

  return {
    env: e.NODE_ENV,
    isProd,
    host: e.HOST,
    port: e.PORT,
    baseUrl,
    secureCookies: baseUrl.startsWith('https://'),
    dataDir,
    dbPath: join(dataDir, e.NODE_ENV === 'test' ? 'lovelit.test.db' : 'lovelit.db'),
    mediaDir: join(dataDir, 'media'),
    rendersDir: join(dataDir, 'renders'),
    previewsDir: join(dataDir, 'share-previews'),
    secret,
    trustProxy: e.TRUST_PROXY,
    allFree: e.ALL_FREE,
    payments: { provider, razorpay },
    merchant: { name: e.MERCHANT_NAME, address: e.MERCHANT_ADDRESS, taxId: e.MERCHANT_TAX_ID },
    uploadMaxBytes: e.UPLOAD_MAX_BYTES,
    maxMediaPerPrincipal: e.MAX_MEDIA_PER_PRINCIPAL,
    render: { enabled: e.RENDER_ENABLED, ffmpeg: e.FFMPEG_PATH, ffprobe: e.FFPROBE_PATH ?? e.FFMPEG_PATH.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1'), chromiumPath: e.CHROMIUM_PATH, retentionHours: e.RENDER_RETENTION_HOURS },
    logLevel: e.LOG_LEVEL,
    publicDir: join(ROOT, 'public'),
    contentDir: join(ROOT, 'content'),
  };
}
