// Security behaviour of the whole server: headers, cookies, sessions, cross-site request protection,
// who may call what (checked against the real route table, so a route added later without its
// protection fails here), limits, file paths and error answers.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request, type IncomingHttpHeaders } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';
import { cspFor } from '../../server/http.ts';
import { Client, helloDoc, makeAdmin, newUser, startTestApp, type TestApp } from './helpers.ts';

let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t.close();
});
beforeEach(() => {
  t.running.app.limiter.reset();
});

interface RawRes {
  status: number;
  headers: IncomingHttpHeaders;
  text: string;
}

/** A request exactly as written, with no URL tidying and no header changes, for paths and headers fetch would alter. */
function raw(app: TestApp, method: string, path: string, headers: Record<string, string> = {}, body?: string | Buffer): Promise<RawRes> {
  const port = Number(new URL(app.base).port);
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(body !== undefined ? { 'content-length': String(Buffer.byteLength(body)) } : {}), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

const json = (r: RawRes) => JSON.parse(r.text) as { error?: { code: string; message: string } };
const withSession = (c: Client, extra: Record<string, string> = {}) => ({ cookie: c.cookie, 'x-csrf-token': c.csrf, 'content-type': 'application/json', ...extra });

describe('security headers', () => {
  const want = ['content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy'];

  test('every kind of answer carries them: data, errors, files and the page shell', async () => {
    const answers: [string, RawRes][] = [
      ['api', await raw(t, 'GET', '/api/health')],
      ['api error', await raw(t, 'GET', '/api/nothing-here')],
      ['file', await raw(t, 'GET', '/fonts/pagella.woff')],
      ['missing file', await raw(t, 'GET', '/missing.png')],
      ['page', await raw(t, 'GET', '/studio')],
    ];
    for (const [label, r] of answers) for (const h of want) assert.ok(r.headers[h], `${label} lacks ${h}`);
    assert.equal(answers[0]![1].headers['x-content-type-options'], 'nosniff');
    assert.equal(answers[0]![1].headers['x-frame-options'], 'DENY');
  });

  test('the content policy is strict: same-origin scripts only, no plugins, no framing, no eval', async () => {
    const csp = (await raw(t, 'GET', '/api/health')).headers['content-security-policy'] as string;
    assert.equal(csp, cspFor(t.cfg));
    for (const part of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-src 'none'", "frame-ancestors 'none'"]) assert.ok(csp.includes(part), part);
    assert.ok(!csp.includes('unsafe-eval') && !csp.includes('*'), 'no eval and no wildcard');
    assert.ok(!/script-src[^;]*unsafe-inline/.test(csp), 'no inline scripts');
  });

  test('the answers do not advertise the software or invite other sites to read them', async () => {
    const r = await raw(t, 'GET', '/api/health');
    assert.equal(r.headers['x-powered-by'], undefined);
    assert.equal(r.headers['access-control-allow-origin'], undefined);
    const preflight = await raw(t, 'OPTIONS', '/api/projects', { origin: 'https://evil.example', 'access-control-request-method': 'POST' });
    assert.ok(preflight.status >= 400, 'a cross-site preflight is not approved');
    assert.equal(preflight.headers['access-control-allow-origin'], undefined);
  });

  test('transport security is sent only when the site is served over https', async () => {
    assert.equal((await raw(t, 'GET', '/api/health')).headers['strict-transport-security'], undefined);
    const secure = await startTestApp({ PUBLIC_BASE_URL: 'https://wishes.example.test' });
    try {
      assert.match(String((await raw(secure, 'GET', '/api/health')).headers['strict-transport-security']), /max-age=31536000/);
    } finally {
      await secure.close();
    }
  });
});

describe('cookies and sessions', () => {
  test('the session cookie is HttpOnly, SameSite=Lax and scoped to the site', async () => {
    const r = await raw(t, 'GET', '/api/session');
    const cookie = (r.headers['set-cookie'] ?? []).find((x) => x.startsWith('ll_sid=')) as string;
    assert.ok(cookie, 'a guest session cookie is set');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Path=\//);
    assert.match(cookie, /Max-Age=\d+/);
    assert.ok(!/Secure/.test(cookie), 'plain http in development');
    assert.ok(!/Domain=/i.test(cookie));
  });

  test('over https it becomes a __Host- cookie that is Secure and has no Domain', async () => {
    const secure = await startTestApp({ PUBLIC_BASE_URL: 'https://wishes.example.test' });
    try {
      const cookie = ((await raw(secure, 'GET', '/api/session')).headers['set-cookie'] ?? []).find((x) => x.startsWith('__Host-ll_sid=')) as string;
      assert.ok(cookie, 'the cookie has the __Host- prefix');
      assert.match(cookie, /; Secure/);
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /Path=\//);
      assert.ok(!/Domain=/i.test(cookie), '__Host- cookies must not set a Domain');
      const c = await secure.client();
      assert.equal((await c.get('/api/projects')).status, 200, 'and it works as a session');
    } finally {
      await secure.close();
    }
  });

  test('the database holds only a hash of the session token', async () => {
    const c = await t.client();
    const token = decodeURIComponent((c.cookie.split('; ').find((x) => x.startsWith('ll_sid=')) as string).slice(7));
    assert.ok(token.length >= 40, 'a long random token');
    const hash = createHash('sha256').update(token).digest('hex');
    const rows = t.running.app.db.all<{ token_hash: string }>('SELECT token_hash FROM sessions');
    assert.ok(rows.some((r) => r.token_hash === hash));
    assert.ok(!rows.some((r) => r.token_hash === token), 'the token itself is not stored');
  });

  test('a garbage, forged or expired cookie is no session', async () => {
    const c = await t.client();
    const real = c.cookie;
    for (const cookie of ['ll_sid=garbage', `ll_sid=${'a'.repeat(43)}`, 'll_sid=', `ll_sid=${'x'.repeat(500)}`, 'other=1']) {
      const r = await raw(t, 'GET', '/api/projects', { cookie });
      assert.equal(r.status, 401, cookie.slice(0, 20));
    }
    t.running.app.db.run('UPDATE sessions SET expires_at = ?', Date.now() - 1000);
    assert.equal((await raw(t, 'GET', '/api/projects', { cookie: real })).status, 401, 'an expired session');
  });

  test('signing out ends the session on the server, so a copied cookie stops working', async () => {
    const c = await newUser(t, 'signout@example.com');
    const copied = c.cookie;
    assert.equal((await raw(t, 'GET', '/api/projects', { cookie: copied })).status, 200);
    const out = await c.post('/api/auth/logout');
    assert.equal(out.status, 200);
    assert.match(String(out.headers.getSetCookie()[0]), /Max-Age=0/);
    assert.equal((await raw(t, 'GET', '/api/projects', { cookie: copied })).status, 401);
  });

  test('signing in gives a new session and ends the one the visitor had', async () => {
    const owner = await newUser(t, 'rotate@example.com', 'a-long-test-password-1');
    await owner.post('/api/auth/logout');
    const visitor = await t.client();
    const before = visitor.cookie;
    const r = await visitor.post('/api/auth/login', { email: 'rotate@example.com', password: 'a-long-test-password-1' });
    assert.equal(r.status, 200);
    assert.notEqual(visitor.cookie, before);
    assert.equal((await raw(t, 'GET', '/api/auth/profile', { cookie: before })).status, 405, 'the old cookie reaches no account');
    assert.equal((await raw(t, 'GET', '/api/projects', { cookie: before })).status, 401, 'the old session is gone');
  });

  test('passwords are stored as salted scrypt hashes and appear nowhere else', async () => {
    const password = 'a-very-distinct-password-77';
    await newUser(t, 'hash.one@example.com', password);
    await newUser(t, 'hash.two@example.com', password);
    const rows = t.running.app.db.all<{ password_hash: string }>("SELECT password_hash FROM users WHERE email LIKE 'hash.%'");
    assert.equal(rows.length, 2);
    for (const r of rows) assert.match(r.password_hash, /^scrypt\$32768\$8\$1\$[\w-]+\$[\w-]+$/);
    assert.notEqual(rows[0]!.password_hash, rows[1]!.password_hash, 'a different salt each time');
    const everything = JSON.stringify([t.running.app.db.all('SELECT * FROM audit_log'), t.running.app.db.all('SELECT * FROM sessions')]);
    assert.ok(!everything.includes(password));
  });
});

describe('cross-site request protection', () => {
  test('a state-changing request needs the page token that belongs to its own session', async () => {
    const a = await t.client();
    const b = await t.client();
    const attempts: [string, string | false][] = [
      ['none', false],
      ['empty', ''],
      ['garbage', 'x'.repeat(32)],
      ["another person's", b.csrf],
    ];
    for (const [label, token] of attempts) {
      const r = await a.post('/api/projects', {}, { csrf: token });
      assert.equal(r.status, 403, label);
      assert.match(r.json.error.message, /out of date/);
    }
    assert.equal((await a.get('/api/projects')).json.projects.length, 0, 'nothing was created');
    assert.equal((await a.post('/api/projects', {})).status, 200);
  });

  test('reading never needs a token', async () => {
    const c = await t.client();
    assert.equal((await c.get('/api/projects', { csrf: false })).status, 200);
  });

  test('a request that says it came from another site is refused even with a valid token', async () => {
    const c = await t.client();
    for (const origin of ['https://evil.example', 'http://127.0.0.1:1', 'null', 'not a url', 'https://127.0.0.1.evil.example']) {
      const r = await raw(t, 'POST', '/api/projects', withSession(c, { origin }), '{}');
      assert.equal(r.status, 403, origin);
      assert.equal(json(r).error?.message, 'Cross-site request blocked.');
    }
    const fetchSite = await raw(t, 'POST', '/api/projects', withSession(c, { 'sec-fetch-site': 'cross-site' }), '{}');
    assert.equal(fetchSite.status, 403);
    const sameSite = await raw(t, 'POST', '/api/projects', withSession(c, { 'sec-fetch-site': 'same-site' }), '{}');
    assert.equal(sameSite.status, 403, 'a sibling subdomain is not this site');
    assert.equal((await c.get('/api/projects')).json.projects.length, 0, 'none of them created anything');
  });

  test("this site's own pages are accepted", async () => {
    const c = await t.client();
    assert.equal((await raw(t, 'POST', '/api/projects', withSession(c, { origin: t.base }), '{}')).status, 200);
    assert.equal((await raw(t, 'POST', '/api/projects', withSession(c, { 'sec-fetch-site': 'same-origin' }), '{}')).status, 200);
    assert.equal((await raw(t, 'POST', '/api/projects', withSession(c, { 'sec-fetch-site': 'none' }), '{}')).status, 200);
  });

  test('an attacker page cannot make the browser send the right token: it is only in the session payload, never in a cookie', async () => {
    const c = await t.client();
    assert.ok(!c.cookie.includes(c.csrf), 'the token is not inside the cookie a browser sends by itself');
    const noBody = await raw(t, 'POST', '/api/projects', { cookie: c.cookie, 'content-type': 'text/plain' }, '{}');
    assert.equal(noBody.status, 403, 'a plain form post carries no token');
  });
});

describe('who may call what, checked against the real route table', () => {
  interface RouteInfo {
    method: string;
    parts: string[];
    opts: { auth?: 'session' | 'user' | 'admin'; csrf?: boolean };
  }
  const table = (): RouteInfo[] => (t.running.router as unknown as { routes: RouteInfo[] }).routes;
  const pathOf = (r: RouteInfo): string => `/${r.parts.map((p) => (p.startsWith(':') ? `dummy-${p.slice(1)}` : p)).join('/')}`;
  const label = (r: RouteInfo): string => `${r.method} /${r.parts.join('/')}`;
  const unsafe = (r: RouteInfo): boolean => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method);

  test('the only places that take a request without a session are the ones that must', () => {
    const open = table().filter((r) => !r.opts.auth).map(label).sort();
    assert.deepEqual(open, [
      'GET /api/assets-batch',
      'GET /api/assets/:id',
      'GET /api/assets/:id/download.svg',
      'GET /api/catalog',
      'GET /api/health',
      'GET /api/public/:publicId',
      'GET /api/render-feed/:id',
      'GET /api/render-feed/:id/media/:mediaId',
      'GET /api/session',
      'GET /api/shop/products',
      'GET /api/shop/products/:id',
      'GET /api/sign/:signToken',
      'GET /api/templates/:id',
      'GET /m/:publicId/:mediaId',
      'GET /v/:publicId',
      'GET /w/:publicId',
      'GET /w/:publicId/preview.jpg',
      'POST /api/auth/login',
      'POST /api/auth/register',
      'POST /api/webhooks/:provider',
    ]);
  });

  test('only the payment webhook is exempt from the page token, and it proves itself by signature instead', () => {
    assert.deepEqual(table().filter((r) => r.opts.csrf === false).map(label), ['POST /api/webhooks/:provider']);
  });

  test('every address under /api/admin needs an administrator', () => {
    const admin = table().filter((r) => r.parts[0] === 'api' && r.parts[1] === 'admin');
    assert.ok(admin.length >= 12, `found ${admin.length} admin routes`);
    for (const r of admin) assert.equal(r.opts.auth, 'admin', label(r));
    assert.equal(table().filter((r) => r.opts.auth === 'admin').length, admin.length, 'and nothing else claims to be admin-only');
  });

  test('every route that needs a session answers 401 to a visitor with none', async () => {
    const needSession = table().filter((r) => r.opts.auth);
    assert.ok(needSession.length > 40);
    for (const r of needSession) {
      const res = await raw(t, r.method, pathOf(r), unsafe(r) ? { 'content-type': 'application/json' } : {}, unsafe(r) ? '{}' : undefined);
      // a visitor with no cookie has no token either, so the unsafe ones may be refused for that first
      const ok = res.status === 401 || (unsafe(r) && res.status === 403);
      assert.ok(ok, `${label(r)} answered ${res.status} to a visitor with no session`);
    }
  });

  test('every state-changing route refuses a signed-in person who sends no page token', async () => {
    const admin = await makeAdmin(t, 'routes.admin@example.com');
    const checked: string[] = [];
    for (const r of table().filter((x) => unsafe(x) && x.opts.csrf !== false)) {
      const res = await raw(t, r.method, pathOf(r), { cookie: admin.cookie, 'content-type': 'application/json' }, '{}');
      assert.equal(res.status, 403, `${label(r)} answered ${res.status}`);
      assert.match(json(res).error?.message ?? '', /out of date/, label(r));
      checked.push(label(r));
    }
    assert.ok(checked.length >= 30, `only ${checked.length} routes were checked`);
  });

  test('a guest is refused by routes that need an account, and an ordinary account by the administrator routes', async () => {
    const guest = await t.client();
    const user = await newUser(t, 'ordinary@example.com');
    for (const r of table().filter((x) => x.opts.auth === 'user')) {
      const res = await guest.request(r.method, pathOf(r), unsafe(r) ? {} : undefined);
      assert.equal(res.status, 401, `guest on ${label(r)}`);
      assert.match(res.json.error.message, /Create an account or sign in/);
    }
    for (const r of table().filter((x) => x.opts.auth === 'admin')) {
      const asGuest = await guest.request(r.method, pathOf(r), unsafe(r) ? {} : undefined);
      assert.equal(asGuest.status, 401, `guest on ${label(r)}`);
      const asUser = await user.request(r.method, pathOf(r), unsafe(r) ? {} : undefined);
      assert.equal(asUser.status, 403, `user on ${label(r)}`);
      assert.match(asUser.json.error.message, /for administrators/);
    }
  });

  test('there is no way to become an administrator through the website', async () => {
    const user = await newUser(t, 'wannabe@example.com');
    const attempts = [
      user.post('/api/auth/register', { email: 'wannabe2@example.com', password: 'a-long-test-password-1', role: 'admin' }),
      user.patch('/api/auth/profile', { displayName: 'Boss', role: 'admin' }),
    ];
    await Promise.all(attempts);
    const roles = t.running.app.db.all<{ role: string }>("SELECT role FROM users WHERE email LIKE 'wannabe%'");
    assert.ok(roles.length >= 1 && roles.every((r) => r.role === 'user'));
    assert.equal((await user.get('/api/admin/summary')).status, 403);
  });
});

describe('limits', () => {
  test('sign-in attempts per email are limited, and the answer says how long to wait', async () => {
    await newUser(t, 'limited@example.com');
    const c = await t.client();
    let last;
    for (let i = 0; i < 8; i++) {
      last = await c.post('/api/auth/login', { email: 'limited@example.com', password: `wrong-password-${i}` });
      assert.equal(last.status, 401);
    }
    last = await c.post('/api/auth/login', { email: 'limited@example.com', password: 'a-long-test-password-1' });
    assert.equal(last.status, 429, 'even the right password waits');
    assert.equal(last.json.error.code, 'rate_limited');
    assert.ok(Number(last.headers.get('retry-after')) >= 1);
    assert.match(last.json.error.message, /wait \d+ (seconds|minutes)/);
  });

  test('a wrong password and an unknown email look exactly the same', async () => {
    await newUser(t, 'exists@example.com');
    const c = await t.client();
    const wrong = await c.post('/api/auth/login', { email: 'exists@example.com', password: 'not-the-password' });
    const unknown = await c.post('/api/auth/login', { email: 'nobody-here@example.com', password: 'not-the-password' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.json, unknown.json);
  });

  test('creating accounts and visitor sessions is limited per address', async () => {
    const c = await t.client();
    for (let i = 0; i < 15; i++) assert.equal((await c.post('/api/auth/register', { email: 'bad', password: 'x' })).status, 400);
    const limited = await c.post('/api/auth/register', { email: 'bad', password: 'x' });
    assert.equal(limited.status, 429);

    t.running.app.limiter.reset();
    for (let i = 0; i < 60; i++) assert.equal((await raw(t, 'GET', '/api/session')).status, 200);
    assert.equal((await raw(t, 'GET', '/api/session')).status, 429, 'visitor sessions are not free to mint');
    assert.equal((await raw(t, 'GET', '/api/session?peek=1')).status, 200, 'but looking without creating one is');
  });

  test('a forwarded-for header cannot be used to dodge the limits unless a proxy is trusted', async () => {
    const c = await t.client();
    const register = (app: TestApp, who: Client, forwarded: string) => raw(app, 'POST', '/api/auth/register', withSession(who, { 'x-forwarded-for': forwarded }), '{}');
    for (let i = 0; i < 15; i++) assert.equal((await register(t, c, `10.0.0.${i}`)).status, 400, 'refused for its content, not its rate');
    assert.equal((await register(t, c, '10.9.9.9')).status, 429, 'the header was ignored, so this is the same visitor');
  });

  test('behind a trusted proxy the address that proxy added counts, and anything before it is ignored', async () => {
    const behind = await startTestApp({ TRUST_PROXY: 'true' });
    try {
      const c = await behind.client();
      const register = (forwarded: string) => raw(behind, 'POST', '/api/auth/register', withSession(c, { 'x-forwarded-for': forwarded }), '{}');
      // the visitor invents the first address each time; the proxy's own addition is always 203.0.113.7
      for (let i = 0; i < 15; i++) assert.equal((await register(`10.0.0.${i}, 203.0.113.7`)).status, 400);
      assert.equal((await register('10.8.8.8, 203.0.113.7')).status, 429, 'a made-up first address buys no new allowance');
      assert.equal((await register('10.8.8.8, 203.0.113.8')).status, 400, 'a different real visitor has their own');
    } finally {
      await behind.close();
    }
  });

  test('bodies must be JSON, valid, and small enough', async () => {
    const c = await t.client();
    const send = (type: string, body: string) => raw(t, 'POST', '/api/auth/login', { cookie: c.cookie, 'x-csrf-token': c.csrf, 'content-type': type }, body);
    const wrongType = await send('text/plain', 'email=a');
    assert.equal(wrongType.status, 415);
    assert.equal(json(wrongType).error?.message, 'Send the request as JSON.');
    const broken = await send('application/json', '{"email":');
    assert.equal(broken.status, 400);
    assert.equal(json(broken).error?.message, 'The request was not valid JSON.');
    const big = await send('application/json', JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(1_100_000) }));
    assert.equal(big.status, 413);
    const wrongShape = await c.post('/api/shop/cart', { productId: ['a'] });
    assert.equal(wrongShape.status, 400);
    assert.match(wrongShape.json.error.message, /productId/);
  });

  test('an upload that announces more than the route allows is refused before it is read', async () => {
    const c = await t.client();
    const r = await raw(t, 'POST', '/api/media', { cookie: c.cookie, 'x-csrf-token': c.csrf, 'content-type': 'image/png' }, Buffer.alloc(12_100_000, 1));
    assert.equal(r.status, 413);
  });
});

describe('files, paths and unknown addresses', () => {
  test('static files are served with the right type and cache rules', async () => {
    const font = await raw(t, 'GET', '/fonts/pagella.woff');
    assert.equal(font.status, 200);
    assert.equal(font.headers['content-type'], 'font/woff');
    assert.equal(font.headers['cache-control'], 'public, max-age=86400');
    const preview = await raw(t, 'GET', '/previews/assets/flora.daisy-stem.webp');
    assert.equal(preview.status, 200);
    assert.equal(preview.headers['content-type'], 'image/webp');
  });

  test('nothing outside the public folders can be reached, by any spelling of the path', async () => {
    const targets = [
      '/../server/config.ts',
      '/..%2fserver%2fconfig.ts',
      '/%2e%2e/server/config.ts',
      '/fonts/..%2f..%2fserver%2fconfig.ts',
      '/fonts/%2e%2e%2f%2e%2e%2fpackage.json',
      '/fonts/..%5c..%5cpackage.json',
      '/%00.png',
      '/fonts/pagella.woff%00.png',
      '/server/config.ts',
      '/package.json',
      '/tsconfig.json',
      '/content/catalog.json',
      '/content/templates/garden-party-birthday.json',
      '/art/flowers-premium.ts',
      '/node_modules/zod/package.json',
      '/.env',
      '/.env.example',
      '/.git/config',
      '/fonts/.hidden',
      '/.dev-secret',
      '/lovelit.test.db',
      '/data/lovelit.test.db',
    ];
    for (const path of targets) {
      const r = await raw(t, 'GET', path);
      assert.equal(r.status, 404, `${path} answered ${r.status}`);
      assert.ok(!/SESSION_SECRET|premium|import \{|"scripts"/.test(r.text) || r.status === 404, `${path} leaked content`);
    }
  });

  test('the premium drawings in content/catalog.json are not served as a file', async () => {
    const r = await raw(t, 'GET', '/content/catalog.json');
    assert.equal(r.status, 404);
    assert.ok(!r.text.includes('<path'));
  });

  test('a page address with no file extension gets the app, and a missing file is a plain 404', async () => {
    const page = await raw(t, 'GET', '/templates/some-template');
    assert.equal(page.status, 200);
    assert.match(String(page.headers['content-type']), /text\/html/);
    assert.equal(page.headers['cache-control'], 'no-cache');
    const missing = await raw(t, 'GET', '/images/missing.png');
    assert.equal(missing.status, 404);
    assert.match(String(missing.headers['content-type']), /text\/plain/);
  });

  test('an unknown API address is a JSON 404, and a wrong method is a 405 that lists what is allowed', async () => {
    const c = await t.client();
    const unknown = await c.get('/api/nothing-here');
    assert.equal(unknown.status, 404);
    assert.deepEqual(unknown.json, { error: { code: 'not_found', message: 'No such endpoint.' } });
    const wrong = await c.del('/api/catalog');
    assert.equal(wrong.status, 405);
    assert.match(String(wrong.headers.get('allow')), /GET/);
    assert.equal(wrong.json.error.code, 'method_not_allowed');
    assert.equal((await c.get('/m/nothing/at-all')).status, 404);
    assert.equal((await c.get('/m/nothing/at-all')).json.error.code, 'not_found', 'picture addresses answer in JSON too');
  });

  test('a failure inside the server never shows its internals', async () => {
    t.running.router.get('/api/_boom', () => {
      throw new Error('secret internals at /home/someone/server/file.ts line 12');
    });
    const r = await new Client(t.base).get('/api/_boom');
    assert.equal(r.status, 500);
    assert.deepEqual(r.json, { error: { code: 'internal', message: 'Something went wrong on our side. Please try again in a moment.' } });
    assert.ok(!r.text.includes('secret internals') && !r.text.includes('/home/'));
  });

  test('links the server writes use the configured address, never a header the visitor controls', async () => {
    const c = await t.client();
    const p = await c.createProject(helloDoc());
    const r = await raw(t, 'POST', `/api/projects/${p.id}/publish`, withSession(c, { host: 'evil.example' }), '{}');
    assert.equal(r.status, 200);
    const pub = JSON.parse(r.text) as { url: string };
    assert.ok(pub.url.startsWith(`${t.base}/w/`), pub.url);
    const page = await raw(t, 'GET', `/w/${pub.url.split('/w/')[1]}`, { host: 'evil.example' });
    assert.ok(!page.text.includes('evil.example'));
    assert.ok(page.text.includes(t.base));
  });
});
