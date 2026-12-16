// Administration from the command line.
//   node server/cli.ts create-admin you@example.com        (password from LOVELIT_ADMIN_PASSWORD or a hidden prompt)
//   node server/cli.ts reset-password you@example.com     (new password from LOVELIT_NEW_PASSWORD or a hidden prompt)
//   node server/cli.ts grant you@example.com botanical-flowers
//   node server/cli.ts seed
//
// There is no default administrator account and no password in the repository. The first admin is
// created here, on the machine that runs the server.
//
// LOVELIT sends no email, so there is no "forgot my password" link. reset-password is the way an
// operator helps a person who has lost their password: it keeps their role, signs them out
// everywhere and records the reset in the activity log.

import { createInterface } from 'node:readline';
import { loadConfig } from './config.ts';
import { openDatabase } from './db.ts';
import { audit } from './audit.ts';
import { grantCollection } from './entitlements.ts';
import { hashPassword, newId } from './security.ts';
import { seedProducts } from './seed.ts';
import { COLLECTION_BY_ID } from '../shared/collections.ts';

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = process.stdout as NodeJS.WriteStream & { write: (s: string) => boolean };
    const original = out.write.bind(out);
    let muted = false;
    out.write = ((chunk: string) => (muted ? true : original(chunk))) as typeof out.write;
    rl.question(question, (answer) => {
      out.write = original as typeof out.write;
      original('\n');
      rl.close();
      resolve(answer);
    });
    muted = true;
    original(question);
  });
}

async function main(): Promise<void> {
  const [cmd, a, b] = process.argv.slice(2);
  const cfg = loadConfig();
  const db = openDatabase(cfg);
  try {
    if (cmd === 'seed') {
      console.log(`Seeded ${seedProducts(db)} product(s).`);
    } else if (cmd === 'create-admin' && a) {
      const email = a.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
      const password = process.env.LOVELIT_ADMIN_PASSWORD ?? (await promptHidden('Password (min 12 characters): '));
      if (password.length < 12) throw new Error('Use at least 12 characters for an administrator password.');
      const existing = db.get<{ principal_id: string }>('SELECT principal_id FROM users WHERE email = ?', email);
      const hash = await hashPassword(password);
      const now = Date.now();
      if (existing) {
        db.run("UPDATE users SET password_hash = ?, role = 'admin', disabled_at = NULL WHERE principal_id = ?", hash, existing.principal_id);
        audit(db, cfg.secret, null, { action: 'admin.cli_promote', targetType: 'user', targetId: existing.principal_id });
        console.log(`Updated ${email}: now an administrator.`);
      } else {
        const pid = newId('p', 16);
        db.tx(() => {
          db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES (?, 'user', ?, ?)", pid, now, now);
          db.run("INSERT INTO users (principal_id, email, password_hash, display_name, role, created_at) VALUES (?, ?, ?, 'Administrator', 'admin', ?)", pid, email, hash, now);
        });
        audit(db, cfg.secret, null, { action: 'admin.cli_create', targetType: 'user', targetId: pid });
        console.log(`Created administrator ${email}.`);
      }
    } else if (cmd === 'reset-password' && a) {
      const email = a.trim().toLowerCase();
      const user = db.get<{ principal_id: string; role: 'user' | 'admin' }>('SELECT principal_id, role FROM users WHERE email = ?', email);
      if (!user) throw new Error('No account with that email.');
      const password = process.env.LOVELIT_NEW_PASSWORD ?? (await promptHidden('New password (min 12 characters for an administrator, 8 for anyone else): '));
      const shortest = user.role === 'admin' ? 12 : 8;
      if (password.length < shortest) throw new Error(`Use at least ${shortest} characters${user.role === 'admin' ? ' for an administrator password' : ''}.`);
      if (password.length > 200) throw new Error('That password is too long. Use 200 characters or fewer.');
      if (password.toLowerCase() === email) throw new Error('The password should not be the email address.');
      const hash = await hashPassword(password);
      db.tx(() => {
        db.run('UPDATE users SET password_hash = ? WHERE principal_id = ?', hash, user.principal_id);
        db.run('DELETE FROM sessions WHERE principal_id = ?', user.principal_id);
      });
      audit(db, cfg.secret, null, { action: 'admin.cli_reset_password', targetType: 'user', targetId: user.principal_id });
      console.log(`Changed the password for ${email} and signed them out everywhere. Their role is unchanged (${user.role}).`);
    } else if (cmd === 'grant' && a && b) {
      if (!COLLECTION_BY_ID[b]) throw new Error(`Unknown collection "${b}". Known: ${Object.keys(COLLECTION_BY_ID).join(', ')}`);
      const user = db.get<{ principal_id: string }>('SELECT principal_id FROM users WHERE email = ?', a.trim().toLowerCase());
      if (!user) throw new Error('No account with that email.');
      const changed = grantCollection(db, user.principal_id, b, { source: 'admin' });
      audit(db, cfg.secret, null, { action: 'entitlement.cli_grant', targetType: 'user', targetId: user.principal_id, detail: { collectionId: b, changed } });
      console.log(changed ? `Granted ${b} to ${a}.` : `${a} already has ${b}.`);
    } else {
      console.log('Usage:\n  node server/cli.ts create-admin <email>\n  node server/cli.ts reset-password <email>\n  node server/cli.ts grant <email> <collection-id>\n  node server/cli.ts seed');
      process.exitCode = 1;
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
