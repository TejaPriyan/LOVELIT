// A small HTTP layer: routing, one request context, error answers, security headers, cookies and
// static files. Written for LOVELIT so every request passes through the same checks in the same
// order, and nothing about security depends on a route remembering to ask for it.
//
// Order of work for every API request:
//   1. security headers on the answer
//   2. find the route (unknown paths fall through to static files and the web app)
//   3. identify the session from its cookie
//   4. check the route's access rule (session / signed-in user / administrator)
//   5. for state-changing methods: the Origin must be this site, and the CSRF token must match
//   6. rate limit
//   7. run the handler; a returned value becomes a JSON answer

import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib';
import type { ZodType } from 'zod';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { AppT } from './app-types.ts';
import { safeEqual } from './security.ts';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

function chooseEncoding(acceptEncoding: string | undefined): 'br' | 'gzip' | null {
  if (!acceptEncoding) return null;
  if (/\bbr\b/.test(acceptEncoding)) return 'br';
  if (/\bgzip\b/.test(acceptEncoding)) return 'gzip';
  return null;
}

function compressBody(body: string | Buffer, enc: 'br' | 'gzip'): Promise<Buffer> {
  if (enc === 'br') return brotliAsync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } });
  return gzipAsync(body, { level: 6 });
}

// ---- errors ------------------------------------------------------------------------------------------------

export class HttpError extends Error {
  status: number;
  code: string;
  extra: Record<string, unknown>;
  headers: Record<string, string>;
  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
    this.headers = headers;
  }
}

export const E = {
  badRequest: (m: string, extra?: Record<string, unknown>) => new HttpError(400, 'bad_request', m, extra),
  unauthorized: (m = 'Please sign in to continue.', extra?: Record<string, unknown>) => new HttpError(401, 'unauthorized', m, extra),
  payment: (m: string, extra?: Record<string, unknown>) => new HttpError(402, 'payment_required', m, extra),
  forbidden: (m = 'You do not have access to that.', extra?: Record<string, unknown>) => new HttpError(403, 'forbidden', m, extra),
  notFound: (m = 'That could not be found.', extra?: Record<string, unknown>) => new HttpError(404, 'not_found', m, extra),
  conflict: (m: string, extra?: Record<string, unknown>) => new HttpError(409, 'conflict', m, extra),
  gone: (m: string, extra?: Record<string, unknown>) => new HttpError(410, 'gone', m, extra),
  tooLarge: (m = 'That is too large to send.') => new HttpError(413, 'too_large', m),
  unsupported: (m: string) => new HttpError(415, 'unsupported_media_type', m),
  limited: (retryAfterMs: number) => {
    const secs = Math.max(1, Math.ceil(retryAfterMs / 1000));
    const wait = secs >= 120 ? `${Math.ceil(secs / 60)} minutes` : `${secs} seconds`;
    return new HttpError(429, 'rate_limited', `Too many attempts. Please wait ${wait} and try again.`, { retryAfterMs }, { 'Retry-After': String(secs) });
  },
  unavailable: (m: string, extra?: Record<string, unknown>) => new HttpError(503, 'unavailable', m, extra),
};

// ---- logging -----------------------------------------------------------------------------------------------

export interface Logger {
  error(message: string, ...rest: unknown[]): void;
  info(message: string, ...rest: unknown[]): void;
  debug(message: string, ...rest: unknown[]): void;
}

export function makeLogger(level: 'silent' | 'error' | 'info' | 'debug'): Logger {
  const rank = { silent: 0, error: 1, info: 2, debug: 3 }[level];
  const stamp = () => new Date().toISOString();
  return {
    error: (m, ...r) => rank >= 1 && console.error(`${stamp()} ERROR ${m}`, ...r),
    info: (m, ...r) => rank >= 2 && console.log(`${stamp()} INFO  ${m}`, ...r),
    debug: (m, ...r) => rank >= 3 && console.log(`${stamp()} DEBUG ${m}`, ...r),
  };
}

// ---- cookies -------------------------------------------------------------------------------------------------

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    if (!name || name in out) continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[name] = part.slice(i + 1).trim();
    }
  }
  return out;
}

export function serializeCookie(name: string, value: string, opts: { maxAgeSec?: number; secure?: boolean; httpOnly?: boolean; sameSite?: 'Lax' | 'Strict' | 'None'; path?: string } = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path ?? '/'}`];
  if (opts.maxAgeSec !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAgeSec))}`);
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  if (opts.secure) parts.push('Secure');
  parts.push(`SameSite=${opts.sameSite ?? 'Lax'}`);
  return parts.join('; ');
}

// ---- the request context -----------------------------------------------------------------------------------

export interface Principal {
  id: string;
  kind: 'guest' | 'user';
  role: 'user' | 'admin' | null;
  email: string | null;
  displayName: string;
}

export interface SessionInfo {
  tokenHash: string;
  csrf: string;
  expiresAt: number;
}

const COMPRESSIBLE = /^(text\/|application\/(json|javascript)|image\/svg\+xml)/;

export class Ctx {
  app: AppT;
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  params: Record<string, string> = {};
  principal: Principal | null = null;
  session: SessionInfo | null = null;
  ip: string;
  private cookies: string[] = [];
  private bodyCache: Buffer | null = null;

  constructor(app: AppT, req: IncomingMessage, res: ServerResponse, url: URL) {
    this.app = app;
    this.req = req;
    this.res = res;
    this.url = url;
    // Behind one trusted reverse proxy the LAST address in X-Forwarded-For is the one that proxy saw. Earlier
    // entries are whatever the visitor chose to send, so they are never used.
    const forwarded = app.cfg.trustProxy
      ? String(req.headers['x-forwarded-for'] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .at(-1)
      : undefined;
    this.ip = forwarded || req.socket.remoteAddress || '0.0.0.0';
  }

  get db(): Db {
    return this.app.db;
  }
  get cfg(): Config {
    return this.app.cfg;
  }

  query(name: string): string | null {
    return this.url.searchParams.get(name);
  }

  header(name: string): string | undefined {
    const v = this.req.headers[name.toLowerCase()];
    return Array.isArray(v) ? v[0] : v;
  }

  /** The raw request body, refused if it is larger than `limit` bytes. */
  async raw(limit = 1_000_000): Promise<Buffer> {
    if (this.bodyCache) {
      if (this.bodyCache.length > limit) throw E.tooLarge();
      return this.bodyCache;
    }
    const declared = Number(this.header('content-length') ?? 0);
    if (declared > limit) throw E.tooLarge();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of this.req) {
      const b = chunk as Buffer;
      size += b.length;
      if (size > limit) throw E.tooLarge();
      chunks.push(b);
    }
    this.bodyCache = Buffer.concat(chunks);
    return this.bodyCache;
  }

  /** The body as JSON, checked against a schema. Anything else is a 400 that says what to fix. */
  async json<T>(schema: ZodType<T>, maxBytes = 1_000_000): Promise<T> {
    const type = (this.header('content-type') ?? '').toLowerCase();
    if (!type.startsWith('application/json')) throw E.unsupported('Send the request as JSON.');
    const raw = await this.raw(maxBytes);
    let data: unknown;
    try {
      data = raw.length === 0 ? {} : JSON.parse(raw.toString('utf8'));
    } catch {
      throw E.badRequest('The request was not valid JSON.');
    }
    return parseWith(schema, data);
  }

  setCookie(cookie: string): void {
    this.cookies.push(cookie);
  }

  flushCookies(): void {
    if (this.cookies.length && !this.res.headersSent) {
      const existing = this.res.getHeader('Set-Cookie');
      const prior = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
      this.res.setHeader('Set-Cookie', [...prior, ...this.cookies]);
      this.cookies = [];
    }
  }

  async send(status: number, body: string | Buffer, type: string, headers: Record<string, string> = {}): Promise<void> {
    if (this.res.headersSent) return;
    this.flushCookies();
    let payload: string | Buffer = body;
    const out: Record<string, string> = { 'Content-Type': type, ...headers };
    const enc = chooseEncoding(this.header('accept-encoding'));
    const size = typeof body === 'string' ? Buffer.byteLength(body) : body.length;
    if (enc && size > 1024 && COMPRESSIBLE.test(type) && !headers['Content-Encoding']) {
      payload = await compressBody(body, enc);
      out['Content-Encoding'] = enc;
      out.Vary = 'Accept-Encoding';
    }
    out['Content-Length'] = String(typeof payload === 'string' ? Buffer.byteLength(payload) : payload.length);
    this.res.writeHead(status, out);
    this.res.end(this.req.method === 'HEAD' ? undefined : payload);
  }

  sendJson(status: number, data: unknown, headers: Record<string, string> = {}): Promise<void> {
    return this.send(status, JSON.stringify(data), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store', ...headers });
  }

  html(status: number, html: string, headers: Record<string, string> = {}): Promise<void> {
    return this.send(status, html, 'text/html; charset=utf-8', { 'Cache-Control': 'no-store', ...headers });
  }

  redirect(location: string, status = 302): void {
    this.flushCookies();
    this.res.writeHead(status, { Location: location, 'Cache-Control': 'no-store' });
    this.res.end();
  }
}

export function parseWith<T>(schema: ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const field = issue && issue.path.length ? issue.path.join('.') : undefined;
  const message = issue?.message ?? 'Invalid request.';
  // A sentence written for people ends with a full stop and stands on its own. The library's own wording
  // ("Required", "Expected string, received number") needs the field name to mean anything. Either way the
  // field comes back separately, so a form can mark the right input.
  throw E.badRequest(field && !message.endsWith('.') ? `${field}: ${message}` : message, field ? { field } : {});
}

// ---- security headers ----------------------------------------------------------------------------------------

export function cspFor(cfg: Config): string {
  const script = ["'self'"];
  const frame: string[] = ["'none'"];
  const form = ["'self'"];
  const connect = ["'self'"];
  if (cfg.payments.provider === 'razorpay') {
    // Razorpay Checkout loads a script and an iframe from Razorpay. Only added when it is the configured provider.
    script.push('https://checkout.razorpay.com');
    frame.splice(0, 1, 'https://api.razorpay.com', 'https://checkout.razorpay.com');
    connect.push('https://lumberjack.razorpay.com');
  }
  return [
    "default-src 'self'",
    `script-src ${script.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connect.join(' ')}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${form.join(' ')}`,
    `frame-src ${frame.join(' ')}`,
    "frame-ancestors 'none'",
  ].join('; ');
}

function applySecurityHeaders(cfg: Config, res: ServerResponse): void {
  res.setHeader('Content-Security-Policy', cspFor(cfg));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (cfg.secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

// ---- static files ------------------------------------------------------------------------------------------------

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

export function mimeFor(file: string): string {
  return MIME[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/** Turns a request path into a file under `root`, or null if it would leave it or is hidden. */
export function resolveUnder(root: string, requestPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const rootAbs = resolve(root);
  const full = normalize(join(rootAbs, decoded));
  if (full !== rootAbs && !full.startsWith(rootAbs + sep)) return null;
  // no dotfiles anywhere in the path (.env, .git, ...)
  if (decoded.split(/[\\/]/).some((seg) => seg.startsWith('.') && seg !== '')) return null;
  return full;
}

const compressedCache = new Map<string, { stamp: string; body: Buffer }>();
const COMPRESSED_CACHE_MAX = 200;

function lruGet(key: string): { stamp: string; body: Buffer } | undefined {
  const hit = compressedCache.get(key);
  if (!hit) return undefined;
  compressedCache.delete(key);
  compressedCache.set(key, hit);
  return hit;
}

function lruSet(key: string, val: { stamp: string; body: Buffer }): void {
  if (compressedCache.has(key)) compressedCache.delete(key);
  else if (compressedCache.size >= COMPRESSED_CACHE_MAX) {
    const oldest = compressedCache.keys().next().value;
    if (oldest !== undefined) compressedCache.delete(oldest);
  }
  compressedCache.set(key, val);
}

/**
 * Sends a file. Supports conditional requests, byte ranges (so video can be scrubbed) and br/gzip for
 * text. Returns false, sending nothing, if the path is not a regular file.
 */
export async function sendFile(ctx: Ctx, file: string, opts: { cache?: string; type?: string; download?: string } = {}): Promise<boolean> {
  let st;
  try {
    st = await stat(file);
  } catch {
    return false;
  }
  if (!st.isFile()) return false;
  const type = opts.type ?? mimeFor(file);
  const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const headers: Record<string, string> = { 'Content-Type': type, ETag: etag, 'Cache-Control': opts.cache ?? 'public, max-age=300', 'Accept-Ranges': 'bytes' };
  if (opts.download) headers['Content-Disposition'] = `attachment; filename="${opts.download.replace(/[^\w.\- ]/g, '_')}"`;
  ctx.flushCookies();

  if (ctx.header('if-none-match') === etag) {
    ctx.res.writeHead(304, { ETag: etag, 'Cache-Control': headers['Cache-Control'] as string });
    ctx.res.end();
    return true;
  }

  const range = ctx.header('range');
  if (range && !COMPRESSIBLE.test(type)) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (m && (m[1] || m[2])) {
      let start = m[1] ? Number(m[1]) : st.size - Number(m[2]);
      let end = m[1] && m[2] ? Number(m[2]) : st.size - 1;
      start = Math.max(0, start);
      end = Math.min(st.size - 1, end);
      if (start > end || start >= st.size) {
        ctx.res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
        ctx.res.end();
        return true;
      }
      ctx.res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': String(end - start + 1) });
      if (ctx.req.method === 'HEAD') ctx.res.end();
      else createReadStream(file, { start, end }).pipe(ctx.res);
      return true;
    }
  }

  const enc = COMPRESSIBLE.test(type) && st.size > 1024 && st.size < 4_000_000 ? chooseEncoding(ctx.header('accept-encoding')) : null;
  if (enc) {
    const stamp = `${st.size}-${st.mtimeMs}`;
    const cacheKey = `${enc}:${file}`;
    let entry = lruGet(cacheKey);
    if (!entry || entry.stamp !== stamp) {
      entry = { stamp, body: await compressBody(await readFile(file), enc) };
      lruSet(cacheKey, entry);
    }
    ctx.res.writeHead(200, { ...headers, 'Content-Encoding': enc, Vary: 'Accept-Encoding', 'Content-Length': String(entry.body.length) });
    ctx.res.end(ctx.req.method === 'HEAD' ? undefined : entry.body);
    return true;
  }

  ctx.res.writeHead(200, { ...headers, 'Content-Length': String(st.size) });
  if (ctx.req.method === 'HEAD') ctx.res.end();
  else createReadStream(file).pipe(ctx.res);
  return true;
}

// ---- routing -------------------------------------------------------------------------------------------------------

export type Handler = (ctx: Ctx) => unknown | Promise<unknown>;

export interface RouteOptions {
  /** 'session': any visitor with a session (guest or user); 'user': signed in; 'admin': administrator */
  auth?: 'session' | 'user' | 'admin';
  /** set to false only for requests that authenticate themselves (webhooks) */
  csrf?: boolean;
  /** largest body the route accepts, in bytes; a function lets a limit follow the configuration */
  maxBody?: number | ((cfg: Config) => number);
  rate?: { name: string; windowMs: number; max: number; by?: 'principal' };
}

interface Route {
  method: string;
  parts: string[];
  handler: Handler;
  opts: RouteOptions;
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class Router {
  app: AppT;
  authenticate: ((ctx: Ctx) => void) | null = null;
  fallback: ((ctx: Ctx) => Promise<boolean>) | null = null;
  private routes: Route[] = [];

  constructor(app: AppT) {
    this.app = app;
  }

  private add(method: string, path: string, handler: Handler, opts: RouteOptions = {}): void {
    this.routes.push({ method, parts: path.split('/').filter(Boolean), handler, opts });
  }
  get(path: string, handler: Handler, opts?: RouteOptions): void {
    this.add('GET', path, handler, opts);
  }
  post(path: string, handler: Handler, opts?: RouteOptions): void {
    this.add('POST', path, handler, opts);
  }
  put(path: string, handler: Handler, opts?: RouteOptions): void {
    this.add('PUT', path, handler, opts);
  }
  patch(path: string, handler: Handler, opts?: RouteOptions): void {
    this.add('PATCH', path, handler, opts);
  }
  del(path: string, handler: Handler, opts?: RouteOptions): void {
    this.add('DELETE', path, handler, opts);
  }

  private match(method: string, pathname: string): { route: Route; params: Record<string, string> } | { allowed: string[] } | null {
    const segs = pathname.split('/').filter(Boolean);
    const allowed = new Set<string>();
    for (const r of this.routes) {
      if (r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < r.parts.length; i++) {
        const p = r.parts[i] as string;
        const s = segs[i] as string;
        if (p.startsWith(':')) {
          try {
            params[p.slice(1)] = decodeURIComponent(s);
          } catch {
            ok = false;
            break;
          }
        } else if (p !== s) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (r.method === method || (method === 'HEAD' && r.method === 'GET')) return { route: r, params };
      allowed.add(r.method);
    }
    return allowed.size ? { allowed: [...allowed] } : null;
  }

  private sameOrigin(ctx: Ctx): boolean {
    const origin = ctx.header('origin');
    if (origin === undefined) {
      // Browsers send Origin on every cross-site unsafe request; its absence means a non-browser
      // client (curl, tests), which has no ambient cookies to abuse. The CSRF token still applies.
      const site = ctx.header('sec-fetch-site');
      return site === undefined || site === 'same-origin' || site === 'none';
    }
    if (origin === 'null') return false;
    try {
      const o = new URL(origin);
      const base = new URL(ctx.cfg.baseUrl);
      const host = ctx.header('host');
      return o.host === base.host || (host !== undefined && o.host === host);
    } catch {
      return false;
    }
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const cfg = this.app.cfg;
    applySecurityHeaders(cfg, res);
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }
    const ctx = new Ctx(this.app, req, res, url);
    const method = (req.method ?? 'GET').toUpperCase();
    try {
      const found = this.match(method, url.pathname);
      if (found && 'allowed' in found) {
        // the path exists, but not for this method
        if ((method === 'GET' || method === 'HEAD') && this.fallback && (await this.fallback(ctx))) return;
        res.setHeader('Allow', found.allowed.join(', '));
        throw new HttpError(405, 'method_not_allowed', 'That action is not available this way.');
      }
      if (!found) {
        if ((method === 'GET' || method === 'HEAD') && this.fallback && (await this.fallback(ctx))) return;
        throw E.notFound(url.pathname.startsWith('/api/') ? 'No such endpoint.' : 'That page could not be found.');
      }
      const { route, params } = found as { route: Route; params: Record<string, string> };
      ctx.params = params;
      this.authenticate?.(ctx);

      const auth = route.opts.auth;
      if (auth) {
        if (!ctx.principal) throw E.unauthorized('Your session has expired. Reload the page to continue.');
        if (auth === 'user' && ctx.principal.kind !== 'user') throw E.unauthorized('Create an account or sign in to do this.');
        if (auth === 'admin') {
          if (ctx.principal.kind !== 'user') throw E.unauthorized('Sign in to continue.');
          if (ctx.principal.role !== 'admin') throw E.forbidden('This area is for administrators.');
        }
      }

      if (UNSAFE.has(method) && route.opts.csrf !== false) {
        if (!this.sameOrigin(ctx)) throw E.forbidden('Cross-site request blocked.');
        const token = ctx.header('x-csrf-token');
        if (!ctx.session || !token || !safeEqual(token, ctx.session.csrf)) throw E.forbidden('Your page is out of date. Reload it and try again.');
      }

      const rate = route.opts.rate;
      if (rate) {
        const key = rate.by === 'principal' && ctx.principal ? ctx.principal.id : ctx.ip;
        const hit = this.app.limiter.hit({ name: rate.name, windowMs: rate.windowMs, max: rate.max }, key);
        if (!hit.ok) throw E.limited(hit.retryAfterMs);
      }

      // a request that announces a body larger than the route allows is refused before it is read
      const limit = route.opts.maxBody;
      const maxBody = typeof limit === 'function' ? limit(ctx.cfg) : limit;
      if (maxBody !== undefined && Number(ctx.header('content-length') ?? 0) > maxBody) throw E.tooLarge();

      const result = await route.handler(ctx);
      if (!res.headersSent) {
        if (result === undefined) {
          ctx.flushCookies();
          res.writeHead(204);
          res.end();
        } else {
          await ctx.sendJson(200, result);
        }
      }
    } catch (err) {
      await this.fail(ctx, err);
    }
  }

  private async fail(ctx: Ctx, err: unknown): Promise<void> {
    const res = ctx.res;
    if (res.headersSent) {
      // too late to change the answer; make sure the connection ends
      res.destroy();
      return;
    }
    if (err instanceof HttpError) {
      ctx.flushCookies();
      const isApi = ctx.url.pathname.startsWith('/api/') || ctx.url.pathname.startsWith('/m/') || ctx.url.pathname.startsWith('/v/') || (ctx.req.method ?? 'GET') !== 'GET';
      if (!isApi && err.status === 404) {
        await ctx.send(404, 'That page could not be found.', 'text/plain; charset=utf-8', { 'Cache-Control': 'no-store' });
        return;
      }
      const extraHeaders: Record<string, string> = { ...err.headers };
      // When rejecting an oversize body before reading it, flush the 413 payload immediately and
      // briefly drain in-flight request bytes (discarding them without buffering) before ending so
      // HTTP/1.1 clients (notably undici/fetch on Windows) read the 413 cleanly instead of ECONNRESET.
      if (err.status === 413 && !ctx.req.complete) {
        const body = JSON.stringify({ error: { code: err.code, message: err.message, ...err.extra } });
        res.writeHead(413, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'close',
          'Content-Length': String(Buffer.byteLength(body)),
          ...extraHeaders,
        });
        res.write(body);
        await new Promise<void>((resolve) => {
          let done = false;
          let discarded = 0;
          const finish = () => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            ctx.req.off('data', onData);
            ctx.req.off('end', finish);
            ctx.req.off('close', finish);
            ctx.req.off('error', finish);
            res.end();
            resolve();
          };
          const onData = (chunk: Buffer) => {
            discarded += chunk.length;
            if (discarded > 16_000_000) finish();
          };
          const timer = setTimeout(finish, 1000);
          ctx.req.on('data', onData);
          ctx.req.once('end', finish);
          ctx.req.once('close', finish);
          ctx.req.once('error', finish);
          ctx.req.resume();
        });
        return;
      }
      await ctx.sendJson(err.status, { error: { code: err.code, message: err.message, ...err.extra } }, extraHeaders);
      return;
    }
    this.app.log.error(`${ctx.req.method} ${ctx.url.pathname} failed`, err);
    await ctx.sendJson(500, { error: { code: 'internal', message: 'Something went wrong on our side. Please try again in a moment.' } });
  }
}

export async function startServer(router: Router, cfg: Config): Promise<Server> {
  const server = createServer((req, res) => {
    void router.handle(req, res);
  });
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') reject(new Error(`Port ${cfg.port} is already in use. Stop the other program or set PORT to a free port.`));
      else reject(err);
    });
    server.listen(cfg.port, cfg.host, () => resolveListen());
  });
  return server;
}
