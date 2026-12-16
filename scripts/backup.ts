// Makes a consistent copy of everything LOVELIT keeps for people: the database, the uploaded
// pictures and the share previews. It is safe to run while the server is running.
//
//   node scripts/backup.ts /path/to/backups        (npm run backup -- /path/to/backups)
//
// The copy is a new folder named lovelit-backup-<date>Z inside the one you give. The folder can be
// used as it is: point DATA_DIR at it, or copy its contents into an empty data folder (see
// docs/DATABASE.md). Nothing is ever overwritten, and the data folder is never changed.
//
// How the copy stays consistent while people are using the site:
//   * the database is copied with SQLite's own VACUUM INTO, which takes a transaction-consistent
//     snapshot even while the server writes;
//   * the database is copied BEFORE the pictures. An upload writes its files before its database
//     row, so every picture the snapshot knows about is already on disk when the files are copied.
//     (A picture uploaded in between may be in the copy without a row. That is harmless.)
//
// What is not in the copy: the SESSION_SECRET and every other setting (keep those in your secret
// store), finished videos (they are temporary and made again on request) and the web app itself.
// The copy contains personal data, so protect it like the live data.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import type { Config } from '../server/config.ts';
import { loadConfig } from '../server/config.ts';

export interface BackupManifest {
  format: 1;
  createdAt: string;
  environment: string | null;
  databaseFile: string;
  databaseSha256: string;
  integrityCheck: string;
  migrations: string[];
  counts: { users: number; projects: number; publications: number; paidOrders: number; pictures: number };
  files: { pictures: number; previews: number };
}

export class BackupError extends Error {}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');

function filesIn(dir: string): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;
}

function sha256File(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

export function makeBackup(cfg: Pick<Config, 'dbPath' | 'dataDir' | 'mediaDir' | 'previewsDir'>, destination: string, now = new Date()): { folder: string; manifest: BackupManifest } {
  if (!existsSync(cfg.dbPath)) throw new BackupError(`There is no database at ${cfg.dbPath}, so there is nothing to back up. Check DATA_DIR.`);
  const root = resolve(destination);
  const data = resolve(cfg.dataDir);
  if (root === data || root.startsWith(data + sep)) {
    throw new BackupError('Choose a folder outside the data folder. A backup kept next to the data is lost together with it.');
  }
  const folder = join(root, `lovelit-backup-${stamp(now)}`);
  if (existsSync(folder)) throw new BackupError(`${folder} already exists. Wait a second and run it again; a backup is never overwritten.`);
  mkdirSync(folder, { recursive: true });

  // 1. the database, as a consistent snapshot
  const databaseFile = basename(cfg.dbPath);
  const target = join(folder, databaseFile);
  const source = new DatabaseSync(cfg.dbPath);
  try {
    source.exec('PRAGMA busy_timeout = 10000');
    source.prepare('VACUUM INTO ?').run(target);
  } finally {
    source.close();
  }

  // 2. check the copy before anything else is trusted to it
  const copy = new DatabaseSync(target);
  let integrity: string;
  let manifest: BackupManifest;
  try {
    integrity = String((copy.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check);
    const broken = copy.prepare('PRAGMA foreign_key_check').all();
    if (integrity !== 'ok' || broken.length > 0) {
      throw new BackupError(`The copy of the database did not pass its own checks (integrity: ${integrity}, broken references: ${broken.length}). It was left in ${folder} for inspection and must not be used.`);
    }
    const n = (sql: string) => Number((copy.prepare(sql).get() as { n: number }).n);
    const env = copy.prepare("SELECT value FROM meta WHERE key = 'environment'").get() as { value: string } | undefined;
    manifest = {
      format: 1,
      createdAt: now.toISOString(),
      environment: env?.value ?? null,
      databaseFile,
      databaseSha256: '',
      integrityCheck: integrity,
      migrations: (copy.prepare('SELECT id FROM schema_migrations ORDER BY id').all() as { id: string }[]).map((r) => r.id),
      counts: {
        users: n('SELECT COUNT(*) AS n FROM users'),
        projects: n('SELECT COUNT(*) AS n FROM projects WHERE deleted_at IS NULL'),
        publications: n('SELECT COUNT(*) AS n FROM publications'),
        paidOrders: n("SELECT COUNT(*) AS n FROM orders WHERE status IN ('paid', 'refunded')"),
        pictures: n('SELECT COUNT(*) AS n FROM media WHERE deleted_at IS NULL'),
      },
      files: { pictures: 0, previews: 0 },
    };
  } finally {
    copy.close();
  }
  manifest.databaseSha256 = sha256File(target);

  // 3. the files that the database points to
  for (const [from, name] of [[cfg.mediaDir, 'media'], [cfg.previewsDir, 'share-previews']] as const) {
    if (existsSync(from) && statSync(from).isDirectory()) cpSync(from, join(folder, name), { recursive: true, errorOnExist: true, force: false });
  }
  manifest.files = { pictures: filesIn(join(folder, 'media')), previews: filesIn(join(folder, 'share-previews')) };

  writeFileSync(join(folder, 'backup.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { folder, manifest };
}

async function main(): Promise<void> {
  const destination = process.argv[2];
  if (!destination) {
    console.error('Usage: node scripts/backup.ts <folder to put the backup in>');
    process.exitCode = 1;
    return;
  }
  const cfg = loadConfig();
  const { folder, manifest } = makeBackup(cfg, destination);
  const c = manifest.counts;
  console.log(`Backup written to ${folder}`);
  console.log(`  database   ${manifest.databaseFile}, integrity check ${manifest.integrityCheck}`);
  console.log(`  contents   ${c.users} accounts, ${c.projects} wishes, ${c.publications} shared pages, ${c.paidOrders} paid orders`);
  console.log(`  files      ${manifest.files.pictures} picture files, ${manifest.files.previews} share previews (${relative(process.cwd(), folder) || folder})`);
  console.log('This folder holds personal data. Store it somewhere safe and away from this machine.');
  console.log('Settings and secrets (.env, SESSION_SECRET, payment keys) are not included. Keep them in your secret store.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
