# Database migrations

LOVELIT's database structure is described by numbered SQL files in `server/migrations/`. The server applies any that have not been applied yet every time it starts. There is nothing to run by hand.

## How it works

- Files are named `NNN_short_name.sql` (today there is one: `001_init.sql`) and are applied in file-name order.
- The table `schema_migrations` records the name of each applied file and when it was applied. A file that is already recorded is never run again.
- Each file runs inside a transaction together with the row that records it. If the file fails, nothing from it stays and the server stops with the error instead of running on a half-changed database.
- A new, empty database simply applies every file in order. A database that is already current does nothing.

The code is in `openDatabase` in `server/db.ts`.

## Adding a change

1. Write a new file with the next number, for example `server/migrations/002_gift_notes.sql`. Never edit a file that has already been applied anywhere: a database that recorded it will not run it again, so your edit would reach new databases only.
2. Use plain SQL that SQLite accepts. Amounts are integer paise. Times are milliseconds since 1970. Identifiers are random text.
3. Prefer additive changes: a new table, a new column with a default, a new index. `ALTER TABLE ... ADD COLUMN` is cheap. Changing or dropping a column needs the SQLite table-rebuild steps (create a new table, copy, drop, rename) in one file.
4. Update the table list in [DATABASE.md](DATABASE.md).
5. Run `npm test`. The integration tests start real servers on fresh databases, so they apply every migration from scratch.
6. To test against existing data, copy a backup folder to a scratch `DATA_DIR` (see [DATABASE.md](DATABASE.md)), start the server on it and look at the result. Do not try a migration for the first time on live data.

## Upgrading a live site

1. Take a backup: `npm run backup -- /path/to/backups`.
2. Stop the server, update the code, run `npm install` and `npm run build`.
3. Start the server. It applies the new migrations before it accepts any request.
4. Check `/api/health` and sign in.

## Rolling back

Migrations only go forward. There are no "down" files. To go back, stop the server, restore the backup you took before the upgrade (steps in [DATABASE.md](DATABASE.md)) and start the previous version of the code. Anything people did after the backup is lost, which is why the backup comes first.

If you are about to ship a migration that cannot be undone safely (it drops data, for example), say so in its file header and take the backup twice.

## What has been tested, and what has not

Tested: a fresh database applies the whole schema (every integration test does this), a restart on an existing database applies nothing and keeps the data (`backup.test.ts` starts a second server from a backup), and a database made in development is refused by a production server.

Not tested: a migration that changes existing rows. There has been only one migration so far, so the upgrade path from one version to the next is unexercised. The first real second migration deserves a rehearsal on a copy of production data.

## Moving to another database

Not implemented. See "Moving to another database" in [DATABASE.md](DATABASE.md) for what the work involves.
