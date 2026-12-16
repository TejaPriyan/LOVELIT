// The command line tool is how an operator creates the first administrator and helps someone who
// has lost a password (LOVELIT sends no email, so there is no reset link). These tests run the real
// tool against the database of a running test server, the same way an operator would.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client, registerUser, startTestApp, type TestApp } from './helpers.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let t: TestApp;
before(async () => {
  t = await startTestApp();
});
after(async () => {
  await t.close();
});

function cli(args: string[], extraEnv: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'test', DATA_DIR: t.dir, PAYMENTS_PROVIDER: 'simulator', LOG_LEVEL: 'silent', ...extraEnv };
  delete env.SESSION_SECRET;
  delete env.LOVELIT_ADMIN_PASSWORD;
  delete env.LOVELIT_NEW_PASSWORD;
  const r = spawnSync(process.execPath, ['server/cli.ts', ...args], { cwd: ROOT, env: { ...env, ...extraEnv }, encoding: 'utf8', input: '' });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const signIn = async (email: string, password: string) => {
  const c = new Client(t.base);
  await c.init();
  const r = await c.post('/api/auth/login', { email, password });
  if (r.status === 200) c.csrf = r.json.csrf;
  return { c, r };
};

describe('reset-password', () => {
  const email = 'lost.password@example.com';
  const oldPassword = 'the-old-password-1';
  const newPassword = 'a-fresh-password-2';

  test('changes the password, signs the person out everywhere and keeps their role', async () => {
    const person = new Client(t.base);
    await person.init();
    assert.equal((await registerUser(person, email, oldPassword)).status, 200);
    assert.equal((await person.get('/api/projects')).status, 200, 'signed in before the reset');

    const done = cli(['reset-password', email], { LOVELIT_NEW_PASSWORD: newPassword });
    assert.equal(done.status, 0, done.out);
    assert.match(done.out, /Changed the password/);
    assert.match(done.out, /role is unchanged \(user\)/);
    assert.ok(!done.out.includes(newPassword), 'the tool never prints the password');

    // the old browser session no longer works
    assert.equal((await person.get('/api/projects')).status, 401);

    // the old password is refused, the new one works, and the account is still an ordinary one
    const stale = await signIn(email, oldPassword);
    assert.equal(stale.r.status, 401);
    const fresh = await signIn(email, newPassword);
    assert.equal(fresh.r.status, 200);
    assert.equal(fresh.r.json.user.role, 'user');
    assert.equal((await fresh.c.get('/api/admin/summary')).status, 403, 'resetting a password does not make anyone an administrator');
  });

  test('the reset is written to the activity log without the password in it', () => {
    const rows = t.running.app.db.all<{ action: string; actor_role: string; detail: string | null }>("SELECT action, actor_role, detail FROM audit_log WHERE action = 'admin.cli_reset_password'");
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.actor_role, 'system');
    assert.ok(!JSON.stringify(rows).includes('password-2'));
  });

  test('refuses a password that is too short, naming the length', async () => {
    const r = cli(['reset-password', email], { LOVELIT_NEW_PASSWORD: 'short' });
    assert.notEqual(r.status, 0);
    assert.match(r.out, /at least 8 characters/);
    assert.equal((await signIn(email, newPassword)).r.status, 200, 'the password was not changed');
  });

  test('refuses an email that has no account', () => {
    const r = cli(['reset-password', 'nobody@example.com'], { LOVELIT_NEW_PASSWORD: 'a-fresh-password-3' });
    assert.notEqual(r.status, 0);
    assert.match(r.out, /No account with that email/);
  });

  test('an administrator password needs twelve characters, and the role stays administrator', async () => {
    const admin = 'owner@example.com';
    const made = cli(['create-admin', admin], { LOVELIT_ADMIN_PASSWORD: 'twelve-chars-or-more-1' });
    assert.equal(made.status, 0, made.out);

    const short = cli(['reset-password', admin], { LOVELIT_NEW_PASSWORD: 'only-ten-ch' });
    assert.notEqual(short.status, 0);
    assert.match(short.out, /at least 12 characters for an administrator password/);

    const ok = cli(['reset-password', admin], { LOVELIT_NEW_PASSWORD: 'another-long-password-9' });
    assert.equal(ok.status, 0, ok.out);
    assert.match(ok.out, /role is unchanged \(admin\)/);
    const back = await signIn(admin, 'another-long-password-9');
    assert.equal(back.r.status, 200);
    assert.equal(back.r.json.user.role, 'admin');
    assert.equal((await back.c.get('/api/admin/summary')).status, 200);
  });

  test('a call with no email prints the usage and fails', () => {
    const r = cli(['reset-password']);
    assert.notEqual(r.status, 0);
    assert.match(r.out, /Usage:/);
    assert.match(r.out, /reset-password <email>/);
  });
});
