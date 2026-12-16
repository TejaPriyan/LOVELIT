// Accounts: registering, signing in, signing out, sessions, changing a password, deleting an account,
// and what happens to the work of a guest nobody can reach any more.

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { purgeAbandonedGuests } from '../../server/retention.ts';
import { GONE_TEXT } from '../../server/routes/publications.ts';
import { Client, docWithPicture, helloDoc, makeAdmin, newUser, purchase, registerUser, samplePng, startTestApp, upload, type TestApp } from './helpers.ts';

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

const DAY = 86_400_000;
const PASSWORD = 'a-long-test-password-1';
const db = () => t.running.app.db;
const principalOf = (email: string): string => (db().get<{ principal_id: string }>('SELECT principal_id FROM users WHERE email = ?', email) as { principal_id: string }).principal_id;
const ownerOfProject = (id: string): string => (db().get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', id) as { owner_id: string }).owner_id;
const count = (sql: string, ...p: (string | number)[]): number => (db().get<{ n: number }>(sql, ...p) as { n: number }).n;
const anonymous = () => new Client(t.base);
const login = async (email: string, password = PASSWORD, extra: Record<string, unknown> = {}) => {
  const c = await t.client();
  const r = await c.post('/api/auth/login', { email, password, ...extra });
  if (r.status === 200) c.csrf = r.json.csrf;
  return { c, r };
};
const dataUrl = async (): Promise<string> => `data:image/png;base64,${(await samplePng(1600, 900, '#8B4F63')).toString('base64')}`;

describe('registering', () => {
  test('turns the guest into a person in place: the same work, a new session, the old one gone', async () => {
    const c = await t.client();
    const oldCookie = c.cookie;
    const oldCsrf = c.csrf;
    const project = await c.createProject(helloDoc('Made as a guest'));
    const guestId = ownerOfProject(project.id);

    const r = await registerUser(c, 'newcomer@example.com');
    assert.equal(r.status, 200);
    assert.deepEqual(
      { kind: r.json.user.kind, email: r.json.user.email, role: r.json.user.role, displayName: r.json.user.displayName },
      { kind: 'user', email: 'newcomer@example.com', role: 'user', displayName: 'Test person' },
    );
    assert.notEqual(r.json.csrf, oldCsrf, 'a new anti-forgery token');
    assert.notEqual(c.cookie, oldCookie, 'a new session cookie');
    assert.ok(!/password|hash/i.test(r.text), 'no credential in the answer');

    assert.equal(principalOf('newcomer@example.com'), guestId, 'the same record, upgraded: nothing was copied or moved');
    assert.deepEqual((await c.get('/api/projects')).json.projects.map((p: { id: string }) => p.id), [project.id]);

    const stale = new Client(t.base);
    stale.cookie = oldCookie;
    stale.csrf = oldCsrf;
    assert.equal((await stale.get('/api/projects')).status, 401, 'the guest session cannot be used any more');
  });

  test('the email is trimmed and lowercased, and the registration is written to the activity log', async () => {
    const c = await t.client();
    const r = await c.post('/api/auth/register', { email: '  Mixed.Case@Example.COM ', password: PASSWORD });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.email, 'mixed.case@example.com');
    assert.equal(r.json.user.displayName, '', 'the name is optional');
    const id = principalOf('mixed.case@example.com');
    assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.register' AND target_id = ? AND actor_id = ?", id, id), 1);
  });

  test('an email that is taken is refused in any capitalisation, and the guest keeps their work', async () => {
    await newUser(t, 'taken@example.com');
    const c = await t.client();
    const project = await c.createProject(helloDoc('Still mine'));
    for (const email of ['taken@example.com', 'TAKEN@example.com', ' Taken@Example.com ']) {
      const r = await c.post('/api/auth/register', { email, password: PASSWORD });
      assert.equal(r.status, 409, email);
      assert.equal(r.json.error.message, 'An account with this email already exists. Try signing in instead.');
    }
    const session = (await c.get('/api/session')).json;
    assert.equal(session.user.kind, 'guest', 'nothing changed');
    assert.deepEqual((await c.get('/api/projects')).json.projects.map((p: { id: string }) => p.id), [project.id]);
  });

  test('refuses a malformed email with a message that says what to change', async () => {
    const c = await t.client();
    for (const email of ['', 'not-an-email', '@example.com', 'a b@example.com', `${'a'.repeat(250)}@example.com`]) {
      const r = await c.post('/api/auth/register', { email, password: PASSWORD });
      assert.equal(r.status, 400, JSON.stringify(email).slice(0, 40));
      assert.equal(r.json.error.field, 'email');
    }
    assert.equal((await c.post('/api/auth/register', { email: 'x', password: PASSWORD })).json.error.message, 'Enter a valid email address.');
    assert.equal((await c.post('/api/auth/register', { password: PASSWORD })).status, 400, 'no email at all');
    assert.equal((await c.post('/api/auth/register', { email: 'ok@example.com' })).status, 400, 'no password at all');
    assert.equal((await c.get('/api/session')).json.user.kind, 'guest', 'a refused sign-up changes nothing');
  });

  test('refuses short, long, common and email-shaped passwords, and accepts the limits', async () => {
    const c = await t.client();
    const attempt = (password: string, email = 'pw-test@example.com') => c.post('/api/auth/register', { email, password });
    assert.equal((await attempt('1234567')).json.error.message, 'Use at least 8 characters.');
    assert.equal((await attempt('x'.repeat(201))).json.error.message, 'That password is too long.');
    for (const common of ['password1', 'PASSWORD1', '12345678', 'qwerty123']) {
      const r = await attempt(common);
      assert.equal(r.status, 400, common);
      assert.equal(r.json.error.message, 'That password is too common. Choose something harder to guess.');
    }
    for (const same of ['longaddress@example.com', 'LongAddress@Example.com']) {
      const r = await attempt(same, 'longaddress@example.com');
      assert.equal(r.json.error.message, 'Your password should not be your email address.', same);
    }
    assert.equal((await c.get('/api/session')).json.user.kind, 'guest');
    assert.equal((await attempt('Zx9-qw_k', 'short-ok@example.com')).status, 200, 'eight characters are enough');
    const long = await t.client();
    assert.equal((await long.post('/api/auth/register', { email: 'long-ok@example.com', password: 'y'.repeat(200) })).status, 200, 'and 200 are allowed');
    const spaces = await t.client();
    assert.equal((await spaces.post('/api/auth/register', { email: 'spaces-ok@example.com', password: '  spaces and unicode: ñandú  ' })).status, 200);
    assert.equal((await login('spaces-ok@example.com', '  spaces and unicode: ñandú  ')).r.status, 200, 'the password is used exactly as typed, spaces included');
  });
});

describe('signing in and out', () => {
  before(async () => {
    await newUser(t, 'signin@example.com');
  });

  test('works with any capitalisation of the email, and gives a fresh session', async () => {
    const guest = await t.client();
    const guestCookie = guest.cookie;
    const r = await guest.post('/api/auth/login', { email: ' SignIn@Example.com ', password: PASSWORD });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.email, 'signin@example.com');
    assert.equal(r.json.user.kind, 'user');
    assert.notEqual(guest.cookie, guestCookie);
    const stale = new Client(t.base);
    stale.cookie = guestCookie;
    assert.equal((await stale.get('/api/projects')).status, 401, 'the guest session that was open before is closed');
  });

  test('a wrong password, an unknown email and a disabled account all get the same answer', async () => {
    await newUser(t, 'soon-disabled@example.com');
    db().run('UPDATE users SET disabled_at = ? WHERE email = ?', Date.now(), 'soon-disabled@example.com');
    const answers = [];
    for (const [email, password] of [['signin@example.com', 'wrong password here'], ['nobody-at-all@example.com', PASSWORD], ['soon-disabled@example.com', PASSWORD]]) {
      const { r } = await login(email as string, password as string);
      answers.push({ status: r.status, message: r.json.error.message });
    }
    assert.deepEqual(answers, Array(3).fill({ status: 401, message: 'That email and password do not match.' }), 'nothing tells an outsider which accounts exist or are disabled');
  });

  test('signing in does not carry guest work along unless asked, and what is left behind stays with the guest', async () => {
    const guest = await t.client();
    const project = await guest.createProject(helloDoc('Left behind'));
    const guestId = ownerOfProject(project.id);
    const r = await guest.post('/api/auth/login', { email: 'signin@example.com', password: PASSWORD });
    assert.equal(r.status, 200);
    guest.csrf = r.json.csrf;
    const mine = (await guest.get('/api/projects')).json.projects as { id: string }[];
    assert.ok(!mine.some((p) => p.id === project.id), 'the guest draft is not in the account');
    assert.equal(ownerOfProject(project.id), guestId, 'and has not moved');
    assert.notEqual(guestId, principalOf('signin@example.com'));
  });

  test('can bring guest work along: drafts, pictures, shared links, the cart and purchases move to the account', async () => {
    const owner = await newUser(t, 'claimer@example.com');
    await purchase(owner, 'botanical-flower-pack');
    await owner.createProject(helloDoc('Already mine'));

    const guest = await t.client();
    const picture = await upload(guest, await samplePng());
    const project = await guest.createProject(docWithPicture(picture.json.id, 'Brought along'));
    const pub = (await guest.post(`/api/projects/${project.id}/publish`, {})).json;
    await purchase(guest, 'botanical-flower-pack'); // the same pack the account already owns
    await guest.post('/api/shop/cart', { productId: 'vintage-envelope-collection' });
    await guest.post('/api/shop/cart', { productId: 'butterfly-animation-pack' });
    const guestId = ownerOfProject(project.id);
    const guestCookie = guest.cookie;

    const r = await guest.post('/api/auth/login', { email: 'claimer@example.com', password: PASSWORD, claimGuest: true });
    assert.equal(r.status, 200);
    guest.csrf = r.json.csrf;
    const me = principalOf('claimer@example.com');

    assert.equal(ownerOfProject(project.id), me);
    assert.equal(count('SELECT COUNT(*) AS n FROM media WHERE owner_id = ?', guestId), 0);
    assert.equal(count('SELECT COUNT(*) AS n FROM publications WHERE owner_id = ?', guestId), 0);
    assert.deepEqual(((await guest.get('/api/projects')).json.projects as { title: string }[]).map((p) => p.title).sort(), ['Already mine', 'Brought along']);
    assert.equal((await guest.get(`/api/media/${picture.json.id}`)).status, 200, 'the picture is theirs now');
    assert.equal((await anonymous().get(`/api/public/${pub.publicId}`)).status, 200, 'the shared link did not break');
    assert.equal((await guest.get('/api/publications')).json.publications[0].publicId, pub.publicId);

    const cart = (await guest.get('/api/shop/cart')).json.items as { productId: string }[];
    assert.deepEqual(cart.map((i) => i.productId).sort(), ['butterfly-animation-pack', 'vintage-envelope-collection']);
    assert.equal((await guest.get('/api/shop/orders')).json.orders.length, 2, 'both purchases are in the account\'s order history');
    assert.equal(count("SELECT COUNT(*) AS n FROM entitlements WHERE principal_id = ? AND collection_id = 'botanical-flowers' AND revoked_at IS NULL", me), 1, 'an access the account already had is not doubled');

    const stale = new Client(t.base);
    stale.cookie = guestCookie;
    assert.equal((await stale.get('/api/projects')).status, 401, 'the guest session is closed');
  });

  test('signing in as someone else does not move anything, even when asked to', async () => {
    const a = await newUser(t, 'person-a@example.com');
    const project = await a.createProject(helloDoc('Belongs to A'));
    const bBefore = count('SELECT COUNT(*) AS n FROM projects WHERE owner_id = ?', principalOf('signin@example.com'));
    const r = await a.post('/api/auth/login', { email: 'signin@example.com', password: PASSWORD, claimGuest: true });
    assert.equal(r.status, 200);
    assert.equal(ownerOfProject(project.id), principalOf('person-a@example.com'), "A's work stays with A");
    assert.equal(count('SELECT COUNT(*) AS n FROM projects WHERE owner_id = ?', principalOf('signin@example.com')), bBefore, "and B gains nothing from A's");
  });

  test('signing out ends the session, clears the cookie and starts the next visit as a new guest', async () => {
    const { c } = await login('signin@example.com');
    const cookieBefore = c.cookie;
    const r = await c.post('/api/auth/logout');
    assert.deepEqual(r.json, { ok: true });
    const setCookie = r.headers.getSetCookie().join('\n');
    assert.match(setCookie, /ll_sid=;/, 'the cookie is emptied');
    assert.match(setCookie, /Max-Age=0/);
    const used = new Client(t.base);
    used.cookie = cookieBefore;
    assert.equal((await used.get('/api/projects')).status, 401, 'the old cookie is dead on the server, not just in the browser');
    await c.init();
    assert.equal(c.session.user.kind, 'guest');
    assert.equal(c.session.user.email, null);
    assert.equal((await c.get('/api/projects')).json.projects.length, 0, 'nothing of the account is visible');
  });

  test('a session that has run out is refused, and the site then starts a new guest', async () => {
    const { c } = await login('signin@example.com');
    db().run('UPDATE sessions SET expires_at = ? WHERE principal_id = ?', Date.now() - 1000, principalOf('signin@example.com'));
    const r = await c.get('/api/projects');
    assert.equal(r.status, 401);
    assert.equal(r.json.error.message, 'Your session has expired. Reload the page to continue.');
    const again = await c.get('/api/session');
    assert.equal(again.json.user.kind, 'guest');
  });

  test('a session in use is extended at most once a day, and a fresh one is left alone', async () => {
    const { c } = await login('signin@example.com');
    const row = () => db().get<{ expires_at: number }>('SELECT s.expires_at FROM sessions s JOIN users u ON u.principal_id = s.principal_id WHERE u.email = ? ORDER BY s.created_at DESC LIMIT 1', 'signin@example.com') as { expires_at: number };
    const fresh = await c.get('/api/session');
    assert.equal(fresh.headers.getSetCookie().length, 0, 'a session that was just opened is not re-issued');
    const near = Date.now() + 10 * DAY;
    db().run('UPDATE sessions SET expires_at = ? WHERE token_hash IN (SELECT token_hash FROM sessions s JOIN users u ON u.principal_id = s.principal_id WHERE u.email = ?)', near, 'signin@example.com');
    const used = await c.get('/api/session');
    assert.equal(used.status, 200);
    assert.ok(row().expires_at > Date.now() + 29 * DAY, 'pushed out to the full lifetime again');
    assert.match(used.headers.getSetCookie().join('\n'), /ll_sid=/, 'and the cookie was re-issued with the new lifetime');
  });
});

describe('profile and password', () => {
  test('the display name can be changed, is trimmed, and is limited', async () => {
    const c = await newUser(t, 'profile@example.com');
    const r = await c.patch('/api/auth/profile', { displayName: '  Maya Rao  ' });
    assert.equal(r.status, 200);
    assert.equal(r.json.user.displayName, 'Maya Rao');
    assert.equal((await c.patch('/api/auth/profile', { displayName: 'x'.repeat(61) })).status, 400);
    assert.equal((await c.patch('/api/auth/profile', { displayName: '' })).json.user.displayName, '', 'it can be cleared');
    assert.equal((await c.patch('/api/auth/profile', {})).status, 400);
    const guest = await t.client();
    const refused = await guest.patch('/api/auth/profile', { displayName: 'Guest' });
    assert.equal(refused.status, 401);
    assert.equal(refused.json.error.message, 'Create an account or sign in to do this.');
  });

  test('changing the password needs the current one, signs out other devices, and keeps this one signed in', async () => {
    const email = 'changer@example.com';
    const here = await newUser(t, email, 'first-password-123');
    const there = (await login(email, 'first-password-123')).c;
    assert.equal((await there.get('/api/projects')).status, 200);

    const wrong = await here.post('/api/auth/password', { current: 'not the password', next: 'second-password-456' });
    assert.equal(wrong.status, 401);
    assert.equal(wrong.json.error.message, 'Your current password is not right.');
    assert.equal((await there.get('/api/projects')).status, 200, 'a failed attempt signs nobody out');

    const weak = await here.post('/api/auth/password', { current: 'first-password-123', next: 'short' });
    assert.equal(weak.status, 400);
    assert.equal((await here.post('/api/auth/password', { current: 'first-password-123', next: 'password1' })).json.error.message, 'That password is too common. Choose something harder to guess.');
    assert.equal((await here.post('/api/auth/password', { current: 'first-password-123', next: email })).json.error.message, 'Your password should not be your email address.');

    const ok = await here.post('/api/auth/password', { current: 'first-password-123', next: 'second-password-456' });
    assert.deepEqual(ok.json, { ok: true });
    assert.equal((await here.get('/api/projects')).status, 200, 'this session stays');
    assert.equal((await there.get('/api/projects')).status, 401, 'every other session is closed');
    assert.equal((await login(email, 'first-password-123')).r.status, 401, 'the old password no longer works');
    assert.equal((await login(email, 'second-password-456')).r.status, 200, 'the new one does');
    assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'auth.password_changed' AND target_id = ?", principalOf(email)), 1);
  });

  test('guessing the current password is limited', async () => {
    const c = await newUser(t, 'guesser@example.com');
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await c.post('/api/auth/password', { current: `wrong-${i}`, next: 'another-password-789' })).status;
    assert.equal(last, 429, 'the eleventh try within ten minutes is refused');
    assert.equal((await login('guesser@example.com')).r.status, 200, 'the account itself is not locked');
  });
});

describe('deleting an account', () => {
  test('needs the password, and a wrong one erases nothing', async () => {
    const c = await newUser(t, 'keeper@example.com');
    const project = await c.createProject(helloDoc('Keep me'));
    const r = await c.post('/api/account/delete', { password: 'definitely not it' });
    assert.equal(r.status, 401);
    assert.equal(r.json.error.message, 'Your password is not right.');
    assert.equal((await c.get(`/api/projects/${project.id}`)).status, 200);
    const guest = await t.client();
    assert.equal((await guest.post('/api/account/delete', { password: PASSWORD })).status, 401, 'a guest has no account to delete');
  });

  test('erases the work and the files, turns off every link, frees the email, and keeps only the financial records', async () => {
    const email = 'leaving@example.com';
    const c = await newUser(t, email);
    const me = principalOf(email);
    const picture = await upload(c, await samplePng());
    const project = await c.createProject(docWithPicture(picture.json.id, 'Soon gone'));
    const pub = (await c.post(`/api/projects/${project.id}/publish`, { preview: await dataUrl() })).json;
    const order = await purchase(c, 'botanical-flower-pack');
    await c.post('/api/shop/cart', { productId: 'vintage-envelope-collection' });
    const media = db().get<{ file: string; thumb_file: string }>('SELECT file, thumb_file FROM media WHERE id = ?', picture.json.id) as { file: string; thumb_file: string };
    // a finished video, as the renderer would have left it
    mkdirSync(t.cfg.rendersDir, { recursive: true });
    const videoFile = join(t.cfg.rendersDir, 'job_leaving.mp4');
    writeFileSync(videoFile, Buffer.alloc(2000, 1));
    db().run("INSERT INTO render_jobs (id, project_id, owner_id, status, progress, width, height, fps, file, bytes, duration_ms, created_at, finished_at) VALUES ('job_leaving', ?, ?, 'done', 1, 1080, 1080, 30, 'job_leaving.mp4', 2000, 5000, ?, ?)", project.id, me, Date.now(), Date.now());

    for (const f of [media.file, media.thumb_file]) assert.ok(existsSync(join(t.cfg.mediaDir, f)));
    assert.ok(existsSync(join(t.cfg.previewsDir, `${pub.publicId}.jpg`)));
    const visitor = anonymous();
    assert.equal((await visitor.get(`/api/public/${pub.publicId}`)).status, 200);

    const r = await c.post('/api/account/delete', { password: PASSWORD });
    assert.deepEqual(r.json, { ok: true });
    assert.match(r.headers.getSetCookie().join('\n'), /Max-Age=0/, 'the cookie is cleared');
    assert.equal((await c.get('/api/projects')).status, 401, 'the session is gone');

    // what the person made
    const p = db().get<{ doc: string; title: string; deleted_at: number | null }>('SELECT doc, title, deleted_at FROM projects WHERE id = ?', project.id) as { doc: string; title: string; deleted_at: number | null };
    assert.equal(p.doc, '{}');
    assert.equal(p.title, '');
    assert.ok(p.deleted_at);
    const pubRow = db().get<{ status: string; snapshot: string; preview_file: string | null }>('SELECT status, snapshot, preview_file FROM publications WHERE id = ?', pub.id) as { status: string; snapshot: string; preview_file: string | null };
    assert.equal(pubRow.status, 'revoked');
    assert.equal(pubRow.snapshot, '{}', 'the wish itself is erased, not only hidden');
    assert.equal(pubRow.preview_file, null);
    assert.equal(count('SELECT COUNT(*) AS n FROM publication_media WHERE publication_id = ?', pub.id), 0);
    assert.equal(count('SELECT COUNT(*) AS n FROM cart_items WHERE principal_id = ?', me), 0);
    assert.equal(count('SELECT COUNT(*) AS n FROM sessions WHERE principal_id = ?', me), 0);
    assert.equal(count('SELECT COUNT(*) AS n FROM render_jobs WHERE owner_id = ?', me), 0, 'a finished video is removed too');

    // the files on disk
    for (const f of [media.file, media.thumb_file]) assert.ok(!existsSync(join(t.cfg.mediaDir, f)), `${f} is deleted`);
    assert.ok(!existsSync(join(t.cfg.previewsDir, `${pub.publicId}.jpg`)), 'the share preview is deleted');
    assert.ok(!existsSync(videoFile), 'the video file is deleted');

    // what other people now see
    const gone = await visitor.get(`/api/public/${pub.publicId}`);
    assert.equal(gone.status, 410);
    assert.equal(gone.json.error.message, GONE_TEXT.revoked);
    assert.equal((await visitor.get(`/m/${pub.publicId}/${picture.json.id}`)).status, 404);
    assert.equal((await visitor.get(`/w/${pub.publicId}/preview.jpg`)).status, 404);

    // the person's identity is gone, and the email can be used again
    const user = db().get<{ email: string; password_hash: string; display_name: string; disabled_at: number | null }>('SELECT email, password_hash, display_name, disabled_at FROM users WHERE principal_id = ?', me) as { email: string; password_hash: string; display_name: string; disabled_at: number | null };
    assert.equal(user.email, `deleted-${me}@invalid`);
    assert.equal(user.password_hash, '!');
    assert.equal(user.display_name, '');
    assert.ok(user.disabled_at);
    assert.equal((await login(email)).r.status, 401, 'the old password opens nothing');
    const again = await t.client();
    const reborn = await registerUser(again, email);
    assert.equal(reborn.status, 200, 'the email address is free again');
    assert.notEqual(principalOf(email), me);
    assert.equal((await again.get('/api/projects')).json.projects.length, 0, 'and the new account starts empty');

    // money records are kept, without the person
    assert.equal(count('SELECT COUNT(*) AS n FROM orders WHERE id = ?', order.id), 1);
    assert.equal(count("SELECT COUNT(*) AS n FROM payments WHERE order_id = ? AND status = 'captured'", order.id), 1);
    assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'account.deleted' AND target_id = ?", me), 1);
    assert.ok(!JSON.stringify(db().all('SELECT detail FROM audit_log WHERE target_id = ?', me)).includes(email), 'the log does not keep the address');
  });

  test('erases everything in one step: a failure part-way leaves the account as it was', async () => {
    // The content and the account row change in one transaction. Make the last statement fail and check that
    // nothing before it stuck, then put the table back.
    const email = 'atomic@example.com';
    const c = await newUser(t, email);
    const project = await c.createProject(helloDoc('Must survive a failed delete'));
    db().exec('CREATE TRIGGER block_user_update BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT, \'blocked for the test\'); END');
    try {
      const r = await c.post('/api/account/delete', { password: PASSWORD });
      assert.equal(r.status, 500);
      assert.equal(r.json.error.message, 'Something went wrong on our side. Please try again in a moment.');
    } finally {
      db().exec('DROP TRIGGER block_user_update');
    }
    const p = db().get<{ doc: string; deleted_at: number | null }>('SELECT doc, deleted_at FROM projects WHERE id = ?', project.id) as { doc: string; deleted_at: number | null };
    assert.notEqual(p.doc, '{}', 'the draft was not erased');
    assert.equal(p.deleted_at, null);
    assert.equal(count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'account.deleted' AND target_id = ?", principalOf(email)), 0, 'and the log does not claim the account was deleted');
    assert.equal((await c.get(`/api/projects/${project.id}`)).status, 200, 'and the person is still signed in with their work');
  });
});

describe('guest work that nobody can reach', () => {
  /** A guest with a draft, a picture, a shared link with a preview and a finished video. */
  async function guestWithWork(label: string) {
    const c = await t.client();
    const picture = await upload(c, await samplePng());
    const project = await c.createProject(docWithPicture(picture.json.id, `Guest ${label}`));
    const pub = (await c.post(`/api/projects/${project.id}/publish`, { preview: await dataUrl() })).json;
    const id = ownerOfProject(project.id);
    mkdirSync(t.cfg.rendersDir, { recursive: true });
    const jobId = `job_${label}`;
    writeFileSync(join(t.cfg.rendersDir, `${jobId}.mp4`), Buffer.alloc(2000, 1));
    db().run("INSERT INTO render_jobs (id, project_id, owner_id, status, progress, width, height, fps, file, bytes, duration_ms, created_at, finished_at) VALUES (?, ?, ?, 'done', 1, 1080, 1080, 30, ?, 2000, 5000, ?, ?)", jobId, project.id, id, `${jobId}.mp4`, Date.now(), Date.now());
    const media = db().get<{ file: string; thumb_file: string }>('SELECT file, thumb_file FROM media WHERE id = ?', picture.json.id) as { file: string; thumb_file: string };
    return { c, id, project, pub, picture: picture.json.id as string, media, jobId };
  }
  const abandon = (id: string, daysAgo: number) => {
    db().run('DELETE FROM sessions WHERE principal_id = ?', id);
    db().run('UPDATE principals SET last_seen_at = ? WHERE id = ?', Date.now() - daysAgo * DAY, id);
  };

  test('a guest who can still be reached is never touched, however long since they were seen', async () => {
    const g = await guestWithWork('reachable');
    db().run('UPDATE principals SET last_seen_at = ? WHERE id = ?', Date.now() - 400 * DAY, g.id);
    const r = purgeAbandonedGuests(t.running.app);
    assert.equal(r.erased, 0);
    assert.notEqual(db().get<{ doc: string }>('SELECT doc FROM projects WHERE id = ?', g.project.id)?.doc, '{}');
    assert.equal((await anonymous().get(`/api/public/${g.pub.publicId}`)).status, 200);
  });

  test('an abandoned guest is left alone during the grace period', async () => {
    const g = await guestWithWork('grace');
    abandon(g.id, 29);
    assert.deepEqual(purgeAbandonedGuests(t.running.app), { erased: 0, removed: 0 });
    assert.equal((await anonymous().get(`/api/public/${g.pub.publicId}`)).status, 200, 'the link still works at 29 days');
  });

  test('after the grace period the work is erased the way an account is: drafts, pictures, previews, videos and links', async () => {
    const g = await guestWithWork('erased');
    abandon(g.id, 31);
    const r = purgeAbandonedGuests(t.running.app);
    assert.ok(r.erased >= 1);

    assert.equal(db().get<{ doc: string }>('SELECT doc FROM projects WHERE id = ?', g.project.id)?.doc, '{}');
    assert.equal(db().get<{ snapshot: string; status: string }>('SELECT snapshot, status FROM publications WHERE id = ?', g.pub.id)?.snapshot, '{}');
    assert.equal(count('SELECT COUNT(*) AS n FROM render_jobs WHERE owner_id = ?', g.id), 0);
    for (const f of [g.media.file, g.media.thumb_file]) assert.ok(!existsSync(join(t.cfg.mediaDir, f)), `${f} is deleted`);
    assert.ok(!existsSync(join(t.cfg.previewsDir, `${g.pub.publicId}.jpg`)));
    assert.ok(!existsSync(join(t.cfg.rendersDir, `${g.jobId}.mp4`)));

    const visitor = anonymous();
    const gone = await visitor.get(`/api/public/${g.pub.publicId}`);
    assert.equal(gone.status, 410, 'a visitor is told the link was turned off, not that it never existed');
    assert.equal(gone.json.error.message, GONE_TEXT.revoked);
    assert.equal((await visitor.get(`/m/${g.pub.publicId}/${g.picture}`)).status, 404);
  });

  test('running it again does nothing: the erased record is not picked up every time', async () => {
    const g = await guestWithWork('twice');
    abandon(g.id, 60);
    assert.ok(purgeAbandonedGuests(t.running.app).erased >= 1);
    assert.deepEqual(purgeAbandonedGuests(t.running.app), { erased: 0, removed: 0 });
  });

  test('an empty abandoned guest record is removed, and one that paid keeps its financial records', async () => {
    const empty = await t.client();
    const emptyId = (db().get<{ principal_id: string }>('SELECT principal_id FROM sessions ORDER BY rowid DESC LIMIT 1') as { principal_id: string }).principal_id;
    void empty;
    const payer = await t.client();
    const order = await purchase(payer, 'botanical-flower-pack');
    const payerId = (db().get<{ principal_id: string }>('SELECT principal_id FROM orders WHERE id = ?', order.id) as { principal_id: string }).principal_id;
    await payer.createProject(helloDoc('Paid guest draft'));
    abandon(emptyId, 45);
    abandon(payerId, 45);

    const r = purgeAbandonedGuests(t.running.app);
    assert.ok(r.removed >= 1);
    assert.equal(count('SELECT COUNT(*) AS n FROM principals WHERE id = ?', emptyId), 0, 'the empty record is gone');
    assert.equal(count('SELECT COUNT(*) AS n FROM principals WHERE id = ?', payerId), 1, 'the one with an order stays');
    assert.equal(count('SELECT COUNT(*) AS n FROM orders WHERE id = ?', order.id), 1);
    assert.equal(count("SELECT COUNT(*) AS n FROM entitlements WHERE principal_id = ? AND revoked_at IS NULL", payerId), 1);
    assert.equal(count("SELECT COUNT(*) AS n FROM projects WHERE owner_id = ? AND doc <> '{}'", payerId), 0, 'but their draft is erased');
  });

  test('registered people are never purged, whatever their sessions or last visit', async () => {
    const email = 'quiet-member@example.com';
    const c = await newUser(t, email);
    const project = await c.createProject(helloDoc('Quiet but mine'));
    const id = principalOf(email);
    abandon(id, 500);
    purgeAbandonedGuests(t.running.app);
    assert.notEqual(db().get<{ doc: string }>('SELECT doc FROM projects WHERE id = ?', project.id)?.doc, '{}');
    assert.equal((await login(email)).r.status, 200, 'and they can still sign in and find it');
  });

  test('signing in and leaving the guest work behind makes it unreachable, and the housekeeping run later erases it', async () => {
    const email = 'leaves-work@example.com';
    await newUser(t, email);
    const g = await guestWithWork('orphaned');
    const r = await g.c.post('/api/auth/login', { email, password: PASSWORD });
    assert.equal(r.status, 200);
    assert.equal(count('SELECT COUNT(*) AS n FROM sessions WHERE principal_id = ?', g.id), 0, 'nothing can reach the guest work now');
    db().run('UPDATE principals SET last_seen_at = ? WHERE id = ?', Date.now() - 31 * DAY, g.id);
    assert.ok(purgeAbandonedGuests(t.running.app).erased >= 1);
    assert.equal((await anonymous().get(`/api/public/${g.pub.publicId}`)).status, 410);
    assert.equal(count('SELECT COUNT(*) AS n FROM projects WHERE owner_id = ?', principalOf(email)), 0, 'the account itself is untouched');
  });

  test('the server runs it when it starts, so a restarted server catches up', async () => {
    const first = await startTestApp();
    let second: TestApp | undefined;
    try {
      const c = await first.client();
      const project = await c.createProject(helloDoc('Left on a stopped server'));
      const pub = (await c.post(`/api/projects/${project.id}/publish`, {})).json;
      const id = (first.running.app.db.get<{ owner_id: string }>('SELECT owner_id FROM projects WHERE id = ?', project.id) as { owner_id: string }).owner_id;
      first.running.app.db.run('DELETE FROM sessions WHERE principal_id = ?', id);
      first.running.app.db.run('UPDATE principals SET last_seen_at = ? WHERE id = ?', Date.now() - 100 * DAY, id);
      await first.running.close(); // stop the server but keep its data folder

      second = await startTestApp({ DATA_DIR: first.dir });
      const row = second.running.app.db.get<{ snapshot: string; status: string }>('SELECT snapshot, status FROM publications WHERE public_id = ?', pub.publicId);
      assert.equal(row?.snapshot, '{}');
      assert.equal(row?.status, 'revoked');
      assert.equal((await new Client(second.base).get(`/api/public/${pub.publicId}`)).status, 410);
    } finally {
      await second?.close();
      rmSync(first.dir, { recursive: true, force: true });
    }
  });
});

describe('administrators and accounts', () => {
  test('an administrator can delete their own account like anyone, and the others are unaffected', async () => {
    const other = await makeAdmin(t, 'stays-admin@example.com');
    const leaving = await makeAdmin(t, 'leaves-admin@example.com');
    const r = await leaving.post('/api/account/delete', { password: 'an-admin-password-12' });
    assert.equal(r.status, 200);
    assert.equal((await other.get('/api/admin/summary')).status, 200);
    assert.equal((await login('leaves-admin@example.com', 'an-admin-password-12')).r.status, 401);
  });
});
