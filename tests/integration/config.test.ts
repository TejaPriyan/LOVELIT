// Configuration and database safety: the server refuses to start with unsafe settings instead of
// guessing, and the development simulator cannot get anywhere near production data.

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, mock, test } from 'node:test';
import { ConfigError, loadConfig } from '../../server/config.ts';
import { DbSafetyError, openDatabase } from '../../server/db.ts';
import { createPaymentService, PaymentConfigError } from '../../server/payments/service.ts';
import { createSimulatorProvider } from '../../server/payments/simulator.ts';

let dir: string;
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'lovelit-config-'));
});
after(() => {
  rmSync(dir, { recursive: true, force: true });
});
afterEach(() => {
  mock.restoreAll();
});

let n = 0;
const fresh = (): string => join(dir, `d${++n}`);
const prod = (extra: Record<string, string> = {}, data = fresh()) => loadConfig({}, { NODE_ENV: 'production', DATA_DIR: data, SESSION_SECRET: 's'.repeat(40), PUBLIC_BASE_URL: 'https://wishes.example.test', ...extra });
const dev = (extra: Record<string, string> = {}, data = fresh()) => loadConfig({}, { NODE_ENV: 'development', DATA_DIR: data, ...extra });

describe('production settings', () => {
  test('a complete production setup starts with payments off until a provider is chosen', () => {
    const cfg = prod();
    assert.equal(cfg.isProd, true);
    assert.equal(cfg.payments.provider, 'none');
    assert.equal(cfg.secureCookies, true);
    assert.ok(cfg.dbPath.endsWith('lovelit.db'));
  });

  test('a missing or short session secret is refused', () => {
    assert.throws(() => prod({ SESSION_SECRET: '' }), /SESSION_SECRET must be set/);
    assert.throws(() => prod({ SESSION_SECRET: 'too-short' }), (e: unknown) => e instanceof ConfigError && /at least 32 characters/.test(e.message));
  });

  test('the public address is required and must be https', () => {
    assert.throws(() => prod({ PUBLIC_BASE_URL: '' }), /PUBLIC_BASE_URL is required in production/);
    assert.throws(() => prod({ PUBLIC_BASE_URL: 'http://wishes.example.test' }), /must use https/);
  });

  test('the payment simulator can never be chosen in production', () => {
    assert.throws(() => prod({ PAYMENTS_PROVIDER: 'simulator' }), /simulator can never run in production/);
  });

  test('Razorpay needs its credentials, and nothing is simulated in their place', () => {
    assert.throws(() => prod({ PAYMENTS_PROVIDER: 'razorpay' }), (e: unknown) => e instanceof ConfigError && /RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET/.test(e.message) && /Nothing is simulated/.test(e.message));
    assert.throws(() => prod({ PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_live_x' }), /RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET/);
  });

  test('the test-only API address is refused in production', () => {
    assert.throws(
      () => prod({ PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_live_x', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'w', RAZORPAY_API_BASE: 'http://127.0.0.1:9/v1' }),
      /exists only for tests/,
    );
  });

  test('production with a test key still starts, but says so out loud', () => {
    const warn = mock.method(console, 'warn', () => undefined);
    const cfg = prod({ PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'w' });
    assert.equal(cfg.payments.provider, 'razorpay');
    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0]?.arguments[0]), /without a live key/);
  });

  test('production never writes a development secret to disk', () => {
    const data = fresh();
    prod({}, data);
    assert.ok(!existsSync(join(data, '.dev-secret')));
  });
});

describe('development settings', () => {
  test('payments default to the simulator, and the development secret is created once and kept private', () => {
    const data = fresh();
    const a = dev({}, data);
    assert.equal(a.payments.provider, 'simulator');
    assert.equal(a.secureCookies, false);
    const file = join(data, '.dev-secret');
    assert.ok(statSync(file).isFile());
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0, 'only the owner can read it');
    const b = dev({}, data);
    assert.equal(b.secret, a.secret, 'the same secret next time, so development sessions survive a restart');
    assert.equal(readFileSync(file, 'utf8').trim(), a.secret);
    assert.ok(a.secret.length >= 32);
  });

  test('a database file is named for its environment', () => {
    assert.ok(dev().dbPath.endsWith('lovelit.db'));
    assert.ok(loadConfig({}, { NODE_ENV: 'test', DATA_DIR: fresh() }).dbPath.endsWith('lovelit.test.db'));
  });
});

describe('invalid values are reported together, in plain words', () => {
  test('bad numbers and names are refused', () => {
    assert.throws(() => dev({ PORT: '99999' }), (e: unknown) => e instanceof ConfigError && /Invalid configuration/.test(e.message) && /PORT/.test(e.message));
    assert.throws(() => dev({ PAYMENTS_PROVIDER: 'paypal' }), /PAYMENTS_PROVIDER/);
    assert.throws(() => dev({ UPLOAD_MAX_BYTES: '10' }), /UPLOAD_MAX_BYTES/);
    assert.throws(() => dev({ PUBLIC_BASE_URL: 'not a url' }), /PUBLIC_BASE_URL/);
  });

  test('several problems are listed in one message', () => {
    assert.throws(() => dev({ PORT: 'abc', LOG_LEVEL: 'loud' }), (e: unknown) => e instanceof ConfigError && /PORT/.test(e.message) && /LOG_LEVEL/.test(e.message));
  });

  test('a blank value copied from .env.example means "not set"', () => {
    const cfg = dev({ FFPROBE_PATH: '   ', CHROMIUM_PATH: '', PAYMENTS_PROVIDER: '' });
    assert.equal(cfg.payments.provider, 'simulator');
    assert.equal(cfg.render.chromiumPath, undefined);
    assert.equal(cfg.render.ffprobe, 'ffprobe');
  });
});

describe('the simulator refuses to exist in production, in every layer', () => {
  test('the provider will not be built', () => {
    assert.throws(() => createSimulatorProvider({ secret: 'x'.repeat(40), isProd: true }), /cannot be created in production/);
  });

  test('the payment service will not be built, even if configuration were bypassed', () => {
    const cfg = { ...dev(), isProd: true };
    const db = openDatabase({ dbPath: join(fresh(), 'x.db'), env: 'development', isProd: false });
    try {
      assert.throws(() => createPaymentService({ cfg, db }), PaymentConfigError);
    } finally {
      db.close();
    }
  });
});

describe('database safety', () => {
  const open = (path: string, mode: 'development' | 'production') => openDatabase({ dbPath: path, env: mode, isProd: mode === 'production' });

  test('a development database cannot be opened by a production server, and the other way round', () => {
    const a = join(fresh(), 'a.db');
    open(a, 'development').close();
    assert.throws(() => open(a, 'production'), (e: unknown) => e instanceof DbSafetyError && /created for development and cannot be opened by a production server/.test(e.message));
    const b = join(fresh(), 'b.db');
    open(b, 'production').close();
    assert.throws(() => open(b, 'development'), /created for production/);
  });

  test('production refuses a database that holds a simulated entitlement', () => {
    const path = join(fresh(), 'c.db');
    const db = open(path, 'production');
    db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES ('p1', 'guest', 1, 1)");
    db.run("INSERT INTO entitlements (id, principal_id, collection_id, source, granted_at) VALUES ('e1', 'p1', 'botanical-flowers', 'simulated', 1)");
    db.close();
    assert.throws(() => open(path, 'production'), /simulated payments or entitlements and cannot be used in production/);
  });

  test('production refuses a database that holds a simulated payment', () => {
    const path = join(fresh(), 'd.db');
    const db = open(path, 'production');
    db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES ('p1', 'guest', 1, 1)");
    db.run("INSERT INTO orders (id, principal_id, status, total_paise, currency, created_at) VALUES ('o1', 'p1', 'paid', 1900, 'INR', 1)");
    db.run("INSERT INTO payments (id, order_id, provider, provider_order_ref, amount_paise, currency, status, simulated, created_at, updated_at) VALUES ('pay1', 'o1', 'simulator', 'sim_order_x', 1900, 'INR', 'captured', 1, 1, 1)");
    db.close();
    assert.throws(() => open(path, 'production'), DbSafetyError);
  });

  test('a clean production database opens again and again, and migrations run once', () => {
    const path = join(fresh(), 'e.db');
    open(path, 'production').close();
    const db = open(path, 'production');
    try {
      const rows = db.all<{ id: string }>('SELECT id FROM schema_migrations');
      assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
      assert.ok(rows.length >= 1);
      assert.equal(db.get<{ value: string }>("SELECT value FROM meta WHERE key = 'environment'")?.value, 'production');
    } finally {
      db.close();
    }
  });

  test('the database enforces its own rules: foreign keys on, write-ahead log, one active entitlement per collection', () => {
    const db = open(join(fresh(), 'f.db'), 'development');
    try {
      assert.equal(db.get<{ foreign_keys: number }>('PRAGMA foreign_keys')?.foreign_keys, 1);
      assert.equal(db.get<{ journal_mode: string }>('PRAGMA journal_mode')?.journal_mode, 'wal');
      assert.throws(() => db.run("INSERT INTO projects (id, owner_id, title, occasion, mode, doc, created_at, updated_at) VALUES ('x', 'nobody', 't', 'o', 'card', '{}', 1, 1)"), /FOREIGN KEY/);
      db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES ('p1', 'guest', 1, 1)");
      const grant = (id: string) => db.run("INSERT INTO entitlements (id, principal_id, collection_id, source, granted_at) VALUES (?, 'p1', 'botanical-flowers', 'purchase', 1)", id);
      grant('e1');
      assert.throws(() => grant('e2'), /UNIQUE/);
      db.run("UPDATE entitlements SET revoked_at = 2 WHERE id = 'e1'");
      grant('e3');
      assert.throws(() => db.run("INSERT INTO products (id, name, blurb, price_paise, currency, category, collections, license, updated_at) VALUES ('p', 'n', 'b', -5, 'INR', 'flowers', '[]', 'l', 1)"), /CHECK/);
      assert.throws(() => db.run("INSERT INTO products (id, name, blurb, price_paise, currency, category, collections, license, updated_at) VALUES ('p', 'n', 'b', 100, 'USD', 'flowers', '[]', 'l', 1)"), /CHECK/);
    } finally {
      db.close();
    }
  });

  test('a failed transaction leaves nothing behind, and nested ones roll back only their own part', () => {
    const db = open(join(fresh(), 'g.db'), 'development');
    try {
      const count = () => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM principals')?.n;
      assert.throws(() =>
        db.tx(() => {
          db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES ('a', 'guest', 1, 1)");
          throw new Error('boom');
        }),
      );
      assert.equal(count(), 0);
      db.tx(() => {
        db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES ('a', 'guest', 1, 1)");
        assert.throws(() =>
          db.tx(() => {
            db.run("INSERT INTO principals (id, kind, created_at, last_seen_at) VALUES ('b', 'guest', 1, 1)");
            throw new Error('inner');
          }),
        );
      });
      assert.equal(count(), 1, 'only the outer insert survived');
    } finally {
      db.close();
    }
  });
});
