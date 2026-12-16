// SQLite access (node:sqlite) with a tiny typed wrapper, nested transactions and migrations.
// The wrapper keeps SQL in the route files readable and keeps parameter handling in one place:
// booleans become 0/1 and undefined becomes NULL, so a missing value can never be misread.

import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Config } from './config.ts';
import { ROOT } from './config.ts';

export type SqlValue = string | number | bigint | null | Uint8Array;
type Param = SqlValue | boolean | undefined;

const norm = (p: Param): SqlValue => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p);

export class Db {
  raw: DatabaseSync;
  private cache = new Map<string, StatementSync>();
  private depth = 0;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  }

  private stmt(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  run(sql: string, ...params: Param[]): { changes: number; lastInsertRowid: number } {
    const r = this.stmt(sql).run(...params.map(norm));
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }

  get<T = Record<string, unknown>>(sql: string, ...params: Param[]): T | undefined {
    return this.stmt(sql).get(...params.map(norm)) as T | undefined;
  }

  all<T = Record<string, unknown>>(sql: string, ...params: Param[]): T[] {
    return this.stmt(sql).all(...params.map(norm)) as T[];
  }

  /** Runs fn atomically. Nested calls use savepoints, so a failure rolls back only the inner part. */
  tx<T>(fn: () => T): T {
    const outer = this.depth === 0;
    const name = `sp${this.depth}`;
    this.exec(outer ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
    this.depth++;
    try {
      const result = fn();
      this.depth--;
      this.exec(outer ? 'COMMIT' : `RELEASE ${name}`);
      return result;
    } catch (err) {
      this.depth--;
      try {
        this.exec(outer ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
      } catch {
        /* the original error is the one worth reporting */
      }
      throw err;
    }
  }

  checkpoint(): void {
    try {
      this.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      /* ignore when the database is busy or already closing */
    }
  }

  close(): void {
    this.cache.clear();
    this.raw.close();
  }
}

export function metaGet(db: Db, key: string): string | undefined {
  return db.get<{ value: string }>('SELECT value FROM meta WHERE key = ?', key)?.value;
}

export function metaSet(db: Db, key: string, value: string): void {
  db.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

export class DbSafetyError extends Error {}

/**
 * Opens the database, applies migrations and enforces the separation between development and
 * production data: a database born in development can never be used by a production server
 * (and vice versa), and production refuses any database that holds simulated payments.
 */
export function openDatabase(cfg: Pick<Config, 'dbPath' | 'env' | 'isProd'>): Db {
  const db = new Db(cfg.dbPath);
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
  const dir = join(ROOT, 'server', 'migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const done = new Set(db.all<{ id: string }>('SELECT id FROM schema_migrations').map((r) => r.id));
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(dir, f), 'utf8');
    db.tx(() => {
      db.exec(sql);
      db.run('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)', f, Date.now());
    });
  }

  const mode = cfg.isProd ? 'production' : 'development';
  const stored = metaGet(db, 'environment');
  if (!stored) {
    metaSet(db, 'environment', mode);
    metaSet(db, 'created_at', String(Date.now()));
  } else if (stored !== mode) {
    db.close();
    throw new DbSafetyError(
      `This database was created for ${stored} and cannot be opened by a ${mode} server. ` +
        `Use a separate database for each environment (DATA_DIR).`,
    );
  }
  if (cfg.isProd) {
    const sim = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM payments WHERE simulated = 1')?.n ?? 0;
    const simEnt = db.get<{ n: number }>("SELECT COUNT(*) AS n FROM entitlements WHERE source = 'simulated'")?.n ?? 0;
    if (sim > 0 || simEnt > 0) {
      db.close();
      throw new DbSafetyError('This database contains simulated payments or entitlements and cannot be used in production.');
    }
  }
  return db;
}
