// Small security helpers: random tokens, hashing, password storage, constant-time comparison and
// an in-memory rate limiter. No secrets are ever logged or returned from here.

import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');
export const newId = (prefix: string, bytes = 12): string => `${prefix}_${randomBytes(bytes).toString('base64url')}`;

export const sha256hex = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex');
export const hmacHex = (secret: string, data: string | Uint8Array): string => createHmac('sha256', secret).update(data).digest('hex');

/** Constant-time string comparison that tolerates different lengths. */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) {
    // still do a comparison so timing does not reveal the length difference
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

// --- passwords (scrypt) --------------------------------------------------------------------------------

const N = 32768;
const R = 8;
const P = 1;
const KEYLEN = 64;

function scryptAsync(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password.normalize('NFKC'), salt, KEYLEN, { N: n, r, p, maxmem: 128 * n * r * 2 }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, key] = parts as [string, string, string, string, string, string];
  try {
    const expected = Buffer.from(key, 'base64url');
    const actual = await scryptAsync(password, Buffer.from(salt, 'base64url'), Number(n), Number(r), Number(p));
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** Burns about the same time as a real check, so unknown emails are not distinguishable by timing. */
export async function fakePasswordWork(): Promise<void> {
  await scryptAsync('lovelit-dummy', Buffer.alloc(16, 1), N, R, P);
}

// --- rate limiting ----------------------------------------------------------------------------------------

export interface RateRule {
  /** bucket name */
  name: string;
  windowMs: number;
  max: number;
}

export class RateLimiter {
  private buckets = new Map<string, { count: number; resetAt: number }>();
  private lastPrune = 0;

  /** Records a hit. Returns ok=false and a retry delay when the bucket is over its limit. */
  hit(rule: RateRule, key: string, now = Date.now()): { ok: boolean; retryAfterMs: number } {
    if (now - this.lastPrune > 60_000) this.prune(now);
    const k = `${rule.name}:${key}`;
    let b = this.buckets.get(k);
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + rule.windowMs };
      this.buckets.set(k, b);
    }
    b.count++;
    return b.count > rule.max ? { ok: false, retryAfterMs: b.resetAt - now } : { ok: true, retryAfterMs: 0 };
  }

  private prune(now: number): void {
    this.lastPrune = now;
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k);
  }

  reset(): void {
    this.buckets.clear();
  }
}

/** A stable, non-reversible tag for an IP address, for audit logs (raw IPs are not stored). */
export function ipTag(secret: string, ip: string): string {
  return hmacHex(secret, `ip:${ip}`).slice(0, 16);
}
