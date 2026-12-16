// Sessions, guests, registration and sign-in.
//
// Every visitor gets a guest principal on first contact with the API, so people can create
// without an account. Registering upgrades that same principal in place (nothing is copied or
// lost). Signing in to an existing account can optionally bring the guest's work along.
// Session tokens are random, stored only as hashes, and rotated whenever privileges change.

import { z } from 'zod';
import type { Ctx, Router } from './http.ts';
import { E, parseCookies, serializeCookie } from './http.ts';
import { audit } from './audit.ts';
import { ALL_COLLECTION_IDS, entitledCollections } from './entitlements.ts';
import { eraseContent } from './erase.ts';
import { MAX_PROJECTS } from './routes/projects.ts';
import { fakePasswordWork, hashPassword, newId, randomToken, sha256hex, verifyPassword } from './security.ts';
import { A } from './app-types.ts';

const DAY = 86_400_000;
const GUEST_TTL = 180 * DAY;
const USER_TTL = 30 * DAY;

const COMMON_PASSWORDS = new Set(['password', 'password1', '12345678', '123456789', '1234567890', 'qwertyui', 'qwerty123', 'iloveyou', 'letmein1', 'admin123', 'welcome1', 'abcd1234', '11111111']);

export const cookieName = (secure: boolean) => (secure ? '__Host-ll_sid' : 'll_sid');

function setSessionCookie(ctx: Ctx, token: string, ttlMs: number): void {
  ctx.setCookie(serializeCookie(cookieName(ctx.cfg.secureCookies), token, { maxAgeSec: Math.floor(ttlMs / 1000), secure: ctx.cfg.secureCookies, httpOnly: true, sameSite: 'Lax' }));
}

function clearSessionCookie(ctx: Ctx): void {
  ctx.setCookie(serializeCookie(cookieName(ctx.cfg.secureCookies), '', { maxAgeSec: 0, secure: ctx.cfg.secureCookies, httpOnly: true, sameSite: 'Lax' }));
}

interface SessionRow {
  token_hash: string;
  csrf: string;
  expires_at: number;
  principal_id: string;
  kind: 'guest' | 'user';
  email: string | null;
  display_name: string | null;
  role: 'user' | 'admin' | null;
  disabled_at: number | null;
  last_seen_at: number;
}

/** Fills ctx.principal and ctx.session from the session cookie, if it is valid. */
export function authenticate(ctx: Ctx): void {
  const token = parseCookies(ctx.header('cookie'))[cookieName(ctx.cfg.secureCookies)];
  if (!token || token.length < 20 || token.length > 120) return;
  const now = Date.now();
  const row = ctx.db.get<SessionRow>(
    `SELECT s.token_hash, s.csrf, s.expires_at, s.principal_id, p.kind, p.last_seen_at, u.email, u.display_name, u.role, u.disabled_at
       FROM sessions s
       JOIN principals p ON p.id = s.principal_id
       LEFT JOIN users u ON u.principal_id = p.id
      WHERE s.token_hash = ?`,
    sha256hex(token),
  );
  if (!row || row.expires_at <= now || row.disabled_at) return;
  ctx.principal = { id: row.principal_id, kind: row.kind, role: row.role, email: row.email, displayName: row.display_name ?? '' };
  ctx.session = { tokenHash: row.token_hash, csrf: row.csrf, expiresAt: row.expires_at };
  const ttl = row.kind === 'guest' ? GUEST_TTL : USER_TTL;
  // slide the expiry at most once a day so reads stay cheap
  if (row.expires_at - now < ttl - DAY) {
    ctx.db.run('UPDATE sessions SET expires_at = ? WHERE token_hash = ?', now + ttl, row.token_hash);
    setSessionCookie(ctx, token, ttl);
    ctx.session.expiresAt = now + ttl;
  }
  if (now - row.last_seen_at > 3_600_000) ctx.db.run('UPDATE principals SET last_seen_at = ? WHERE id = ?', now, row.principal_id);
}

/** Creates a fresh session for a principal and sets the cookie. Returns the CSRF token. */
function openSession(ctx: Ctx, principalId: string, kind: 'guest' | 'user'): string {
  const token = randomToken(32);
  const csrf = randomToken(24);
  const ttl = kind === 'guest' ? GUEST_TTL : USER_TTL;
  const now = Date.now();
  ctx.db.run('INSERT INTO sessions (token_hash, principal_id, csrf, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)', sha256hex(token), principalId, csrf, now, now + ttl, (ctx.header('user-agent') ?? '').slice(0, 200));
  setSessionCookie(ctx, token, ttl);
  return csrf;
}

function loadPrincipal(ctx: Ctx, principalId: string): void {
  const row = ctx.db.get<{ kind: 'guest' | 'user'; email: string | null; display_name: string | null; role: 'user' | 'admin' | null }>(
    'SELECT p.kind, u.email, u.display_name, u.role FROM principals p LEFT JOIN users u ON u.principal_id = p.id WHERE p.id = ?',
    principalId,
  );
  if (!row) return;
  ctx.principal = { id: principalId, kind: row.kind, role: row.role, email: row.email, displayName: row.display_name ?? '' };
}

function createGuest(ctx: Ctx): void {
  const id = newId('p', 16);
  const now = Date.now();
  ctx.db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES (?, 'guest', ?, ?)", id, now, now);
  const csrf = openSession(ctx, id, 'guest');
  loadPrincipal(ctx, id);
  ctx.session = { tokenHash: '', csrf, expiresAt: now + GUEST_TTL };
}

export function sessionPayload(ctx: Ctx): Record<string, unknown> {
  const app = A(ctx);
  const p = ctx.principal;
  return {
    csrf: ctx.session?.csrf ?? null,
    user: p ? { kind: p.kind, email: p.email, displayName: p.displayName, role: p.role } : null,
    entitlements: ctx.cfg.allFree ? [...ALL_COLLECTION_IDS] : p ? [...entitledCollections(ctx.db, p.id)] : [],
    capabilities: {
      allFree: ctx.cfg.allFree,
      videoRender: app.render.capability(),
      payments: {
        provider: ctx.cfg.payments.provider,
        simulator: ctx.cfg.payments.provider === 'simulator',
        canPurchase: !ctx.cfg.allFree && ctx.cfg.payments.provider !== 'none',
      },
    },
    limits: { uploadMaxBytes: ctx.cfg.uploadMaxBytes, maxMedia: ctx.cfg.maxMediaPerPrincipal },
    environment: ctx.cfg.isProd ? 'production' : 'development',
    baseUrl: ctx.cfg.baseUrl,
  };
}

const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const passwordSchema = z.string().min(8, 'Use at least 8 characters.').max(200, 'That password is too long.');

function checkPassword(pw: string, email: string): void {
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) throw E.badRequest('That password is too common. Choose something harder to guess.');
  if (pw.toLowerCase() === email.toLowerCase()) throw E.badRequest('Your password should not be your email address.');
}

/** Moves everything a guest made to a registered account, respecting account quotas. */
function claimGuestContent(ctx: Ctx, fromId: string, toId: string): void {
  const db = ctx.db;
  db.tx(() => {
    const projectTotal = (db.get<{ n: number }>('SELECT COUNT(*) AS n FROM projects WHERE owner_id IN (?, ?) AND deleted_at IS NULL', toId, fromId)?.n ?? 0);
    if (projectTotal > MAX_PROJECTS) {
      throw E.conflict(`Combining this guest session would exceed the ${MAX_PROJECTS}-project limit on your account. Sign in without bringing guest drafts, or delete older projects first.`);
    }
    const mediaTotal = (db.get<{ n: number }>('SELECT COUNT(*) AS n FROM media WHERE owner_id IN (?, ?)', toId, fromId)?.n ?? 0);
    if (mediaTotal > ctx.cfg.maxMediaPerPrincipal) {
      throw E.conflict(`Combining this guest session would exceed the ${ctx.cfg.maxMediaPerPrincipal}-photo limit on your account. Sign in without bringing guest uploads, or remove older photos first.`);
    }
    db.run('UPDATE projects SET owner_id = ? WHERE owner_id = ?', toId, fromId);
    db.run('UPDATE media SET owner_id = ? WHERE owner_id = ?', toId, fromId);
    db.run('UPDATE voice_notes SET owner_id = ? WHERE owner_id = ?', toId, fromId);
    db.run('UPDATE publications SET owner_id = ? WHERE owner_id = ?', toId, fromId);
    db.run('UPDATE render_jobs SET owner_id = ? WHERE owner_id = ?', toId, fromId);
    db.run('UPDATE orders SET principal_id = ? WHERE principal_id = ?', toId, fromId);
    db.run('INSERT OR IGNORE INTO cart_items (principal_id, product_id, added_at) SELECT ?, product_id, added_at FROM cart_items WHERE principal_id = ?', toId, fromId);
    db.run('DELETE FROM cart_items WHERE principal_id = ?', fromId);
    db.run('UPDATE entitlements SET principal_id = ? WHERE principal_id = ? AND revoked_at IS NULL AND collection_id NOT IN (SELECT collection_id FROM entitlements WHERE principal_id = ? AND revoked_at IS NULL)', toId, fromId, toId);
    db.run('DELETE FROM sessions WHERE principal_id = ?', fromId);
    // the guest principal row stays only if something still references it (orders, old entitlements)
    const refs = db.get<{ n: number }>('SELECT (SELECT COUNT(*) FROM orders WHERE principal_id = ?1) + (SELECT COUNT(*) FROM entitlements WHERE principal_id = ?1) + (SELECT COUNT(*) FROM audit_log WHERE actor_id = ?1) AS n', fromId)?.n ?? 0;
    if (refs === 0) db.run('DELETE FROM principals WHERE id = ?', fromId);
  });
}

/** Removes a person's content and personal data. Financial records are kept but detached from identity. */
export function eraseAccount(ctx: Ctx, principalId: string): void {
  // the content and the account row change together or not at all
  eraseContent(A(ctx), principalId, () => {
    ctx.db.run("UPDATE users SET email = 'deleted-' || principal_id || '@invalid', password_hash = '!', display_name = '', disabled_at = ? WHERE principal_id = ?", Date.now(), principalId);
  });
}

export function installAuth(router: Router): void {
  router.authenticate = authenticate;

  // `?peek=1` answers for whoever is signed in without creating a guest, so browsing the site
  // (home, templates, shop) does not leave a guest record behind for every visitor.
  router.get('/api/session', (ctx) => {
    if (!ctx.principal) {
      if (ctx.query('peek') === '1') return sessionPayload(ctx);
      const r = ctx.app.limiter.hit({ name: 'guest-create', windowMs: 3_600_000, max: 60 }, ctx.ip);
      if (!r.ok) throw E.limited(r.retryAfterMs);
      createGuest(ctx);
    }
    return sessionPayload(ctx);
  });

  router.post(
    '/api/auth/register',
    async (ctx) => {
      const body = await ctx.json(z.object({ email: emailSchema, password: passwordSchema, displayName: z.string().trim().max(60).optional() }));
      checkPassword(body.password, body.email);
      const hash = await hashPassword(body.password);
      const now = Date.now();
      const guest = ctx.principal && ctx.principal.kind === 'guest' ? ctx.principal.id : null;
      const pid = guest ?? newId('p', 16);
      ctx.db.tx(() => {
        if (ctx.db.get('SELECT 1 FROM users WHERE email = ?', body.email)) throw E.conflict('An account with this email already exists. Try signing in instead.');
        if (guest) ctx.db.run("UPDATE principals SET kind = 'user' WHERE id = ?", pid);
        else ctx.db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES (?, 'user', ?, ?)", pid, now, now);
        ctx.db.run('INSERT INTO users (principal_id, email, password_hash, display_name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)', pid, body.email, hash, body.displayName ?? '', 'user', now);
        if (ctx.session) ctx.db.run('DELETE FROM sessions WHERE token_hash = ?', ctx.session.tokenHash);
      });
      const csrf = openSession(ctx, pid, 'user');
      loadPrincipal(ctx, pid);
      ctx.session = { tokenHash: '', csrf, expiresAt: now + USER_TTL };
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'auth.register', targetType: 'user', targetId: pid });
      return sessionPayload(ctx);
    },
    { rate: { name: 'register', windowMs: 3_600_000, max: 15 } },
  );

  router.post(
    '/api/auth/login',
    async (ctx) => {
      const body = await ctx.json(z.object({ email: emailSchema, password: z.string().min(1).max(200), claimGuest: z.boolean().optional() }));
      const perEmail = ctx.app.limiter.hit({ name: 'login-email', windowMs: 600_000, max: 8 }, body.email);
      if (!perEmail.ok) throw E.limited(perEmail.retryAfterMs);
      const user = ctx.db.get<{ principal_id: string; password_hash: string; disabled_at: number | null; role: 'user' | 'admin' }>('SELECT principal_id, password_hash, disabled_at, role FROM users WHERE email = ?', body.email);
      const ok = user && !user.disabled_at ? await verifyPassword(body.password, user.password_hash) : (await fakePasswordWork(), false);
      if (!user || !ok) {
        audit(ctx.db, ctx.cfg.secret, ctx, { action: 'auth.login_failed', detail: { email: body.email } });
        throw E.unauthorized('That email and password do not match.');
      }
      const previous = ctx.principal;
      if (body.claimGuest && previous && previous.kind === 'guest' && previous.id !== user.principal_id) claimGuestContent(ctx, previous.id, user.principal_id);
      else if (ctx.session) ctx.db.run('DELETE FROM sessions WHERE token_hash = ?', ctx.session.tokenHash);
      ctx.db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
      const csrf = openSession(ctx, user.principal_id, 'user');
      loadPrincipal(ctx, user.principal_id);
      ctx.session = { tokenHash: '', csrf, expiresAt: Date.now() + USER_TTL };
      audit(ctx.db, ctx.cfg.secret, ctx, { action: user.role === 'admin' ? 'auth.admin_login' : 'auth.login', targetType: 'user', targetId: user.principal_id });
      return sessionPayload(ctx);
    },
    { rate: { name: 'login-ip', windowMs: 600_000, max: 30 } },
  );

  router.post('/api/auth/logout', (ctx) => {
    if (ctx.session) ctx.db.run('DELETE FROM sessions WHERE token_hash = ?', ctx.session.tokenHash);
    clearSessionCookie(ctx);
    return { ok: true };
  }, { auth: 'session' });

  router.patch('/api/auth/profile', async (ctx) => {
    const body = await ctx.json(z.object({ displayName: z.string().trim().max(60) }));
    ctx.db.run('UPDATE users SET display_name = ? WHERE principal_id = ?', body.displayName, ctx.principal!.id);
    loadPrincipal(ctx, ctx.principal!.id);
    return sessionPayload(ctx);
  }, { auth: 'user' });

  router.post('/api/auth/password', async (ctx) => {
    const body = await ctx.json(z.object({ current: z.string().min(1).max(200), next: passwordSchema }));
    const me = ctx.db.get<{ password_hash: string; email: string }>('SELECT password_hash, email FROM users WHERE principal_id = ?', ctx.principal!.id)!;
    if (!(await verifyPassword(body.current, me.password_hash))) throw E.unauthorized('Your current password is not right.');
    checkPassword(body.next, me.email);
    ctx.db.run('UPDATE users SET password_hash = ? WHERE principal_id = ?', await hashPassword(body.next), ctx.principal!.id);
    // sign out every other device
    ctx.db.run('DELETE FROM sessions WHERE principal_id = ? AND token_hash <> ?', ctx.principal!.id, ctx.session!.tokenHash);
    audit(ctx.db, ctx.cfg.secret, ctx, { action: 'auth.password_changed', targetType: 'user', targetId: ctx.principal!.id });
    return { ok: true };
  }, { auth: 'user', rate: { name: 'password', windowMs: 600_000, max: 10, by: 'principal' } });

  router.post('/api/account/delete', async (ctx) => {
    const body = await ctx.json(z.object({ password: z.string().min(1).max(200) }));
    const me = ctx.db.get<{ password_hash: string }>('SELECT password_hash FROM users WHERE principal_id = ?', ctx.principal!.id)!;
    if (!(await verifyPassword(body.password, me.password_hash))) throw E.unauthorized('Your password is not right.');
    const pid = ctx.principal!.id;
    eraseAccount(ctx, pid);
    // written only once the erasure has worked: the log never says an account was deleted when it was not
    audit(ctx.db, ctx.cfg.secret, ctx, { action: 'account.deleted', targetType: 'user', targetId: pid });
    clearSessionCookie(ctx);
    return { ok: true };
  }, { auth: 'user', rate: { name: 'account-delete', windowMs: 3_600_000, max: 5, by: 'principal' } });
}
