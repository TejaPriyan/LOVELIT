# Database and stored data

LOVELIT keeps everything in one SQLite database file plus a few folders of files, all under one data folder (`DATA_DIR`). There is no database server to install, configure or pay for.

| You want | What you need |
| --- | --- |
| To run LOVELIT | Nothing to configure. The database file and its tables are created on first start. |
| To keep data across restarts | `DATA_DIR` on storage that survives restarts (a normal disk or a mounted volume). |
| To back it up | `npm run backup` (see below). |
| Several server copies behind a load balancer | **Not supported.** SQLite is a local file and uploads are local files. See "Limits". |
| PostgreSQL or another database | **Not implemented.** See "Moving to another database". |

The database uses Node's built-in `node:sqlite` module, which Node still labels experimental and says so with a warning when the server starts. It needs Node 22.18 or newer (`engines` in `package.json`).

## What is in the data folder

`DATA_DIR` defaults to `./data` and is resolved from the project folder, not from where you start the server.

| Path | Contents | Back it up? |
| --- | --- | --- |
| `lovelit.db` | The database. With the server running you will also see `lovelit.db-wal` and `lovelit.db-shm`; they are part of the database. | Yes |
| `media/` | Uploaded pictures, re-encoded as WebP, with a thumbnail each. | Yes |
| `share-previews/` | The 1200 x 630 picture shown when a link is shared in a chat or on a social site. | Yes |
| `renders/` | Finished MP4 videos. Deleted after `RENDER_RETENTION_HOURS` (default 24) and made again on request. | No |
| `.dev-secret` | A random secret created in development only, when `SESSION_SECRET` is empty. | No |
| `lovelit.test.db` | Used instead of `lovelit.db` when `NODE_ENV=test`. | No |

The database and the media folder belong together. A backup of one without the other restores a site whose pictures are missing or whose pictures nobody owns.

## Settings of the database connection

Set when the connection opens (`server/db.ts`): write-ahead logging (`journal_mode = WAL`), foreign keys on, a 5 second busy timeout and `synchronous = NORMAL`. Write-ahead logging lets readers and one writer work at the same time, and a crash loses at most the last few moments of writes rather than corrupting the file. Writes inside one request that must go together use a transaction (`BEGIN IMMEDIATE`); a failure rolls the whole thing back, and nested steps use savepoints.

## Tables

Everything money-related is an integer number of paise. Times are milliseconds since 1970 (UTC). Identifiers are random strings, not counters, so one person's identifier says nothing about another's.

### People and sessions

| Table | What it holds |
| --- | --- |
| `principals` | Whoever can own things: `kind` is `guest` (a browser with a cookie and nothing else) or `user` (an account). Creating an account upgrades the guest's own row in place, so nothing is copied or lost. |
| `users` | One row per account: unique email (case-insensitive), `password_hash`, display name, `role` (`user` or `admin`), `disabled_at`. |
| `sessions` | One row per signed-in browser. Only the SHA-256 of the session token is stored, so a copy of the database cannot be replayed as cookies. Also the CSRF token for that session and its expiry. |

### Wishes, pictures and sharing

| Table | What it holds |
| --- | --- |
| `projects` | A wish being made: title, occasion, mode, the whole document as JSON (`doc`), a revision number for conflict detection, soft-delete time. The document is capped at about 1.8 MB, 30 pages and 200 objects per page. |
| `media` | One row per uploaded picture: size, dimensions, SHA-256, file names. Private to the owner. |
| `publications` | A shared page: the unguessable `public_id` used in the link, status (`active`, `unpublished`, `revoked`, `expired`), the **snapshot** that visitors are shown, the preview file, version, expiry, view count, and who revoked it and why. |
| `publication_media` | Which pictures an active page may show to the public. |

A publication stores a snapshot of the wish at the moment it was published: the document without editor-only parts, the complete drawings of every illustration it uses, and the size of each picture. Editing the wish afterwards changes nothing public until it is published again. The snapshot is capped at 8 MB.

### Shop

| Table | What it holds |
| --- | --- |
| `products` | The only source of prices: `price_paise` (0 to 100,000,000), `currency` (INR only), the collections a product unlocks, `active`, `sort`. Both limits are database CHECK constraints. |
| `cart_items` | One row per person and product. Holds no price. |
| `orders` | One row per checkout: status (`created`, `pending`, `paid`, `failed`, `cancelled`, `refunded`), `total_paise`, the unique `receipt_no` once paid. |
| `order_items` | What was bought, with the name and price **as they were at checkout**, so changing a price later does not rewrite history. |
| `payments` | One row per payment attempt with the provider: provider, the provider's order and payment references, amount, currency, status, and the `simulated` flag. Unique on provider and provider order reference. |
| `payment_events` | Every verified provider event, once. Unique on provider and event id, which is what makes webhook delivery idempotent. Stores the SHA-256 of the body and the outcome, never the body. |
| `entitlements` | Which premium collection a person owns, with where it came from (`purchase`, `admin` or `simulated`) and a `revoked_at`. A partial unique index allows only one active entitlement per person and collection, so a duplicate grant cannot exist. |

See [PAYMENTS.md](PAYMENTS.md) for how these change during a purchase.

### Operations

| Table | What it holds |
| --- | --- |
| `audit_log` | Append-only record of security- and money-relevant actions: time, actor, action, target, a small detail object, and a keyed tag standing in for the visitor's address. Shown in Administration under Activity. |
| `render_jobs` | Video jobs: status, progress, size, file, error. |
| `meta` | Small facts about the database itself: `environment` (see below), `created_at` and `receipt_seq` (the last receipt number). |
| `schema_migrations` | Which migration files have been applied. See [MIGRATIONS.md](MIGRATIONS.md). |

## What is, and is not, stored about people

| Data | How it is stored |
| --- | --- |
| Passwords | Never stored. A salted scrypt hash is (N=32768, r=8, p=1, 16-byte random salt, 64-byte key, password normalised to NFKC first). |
| Session tokens | Only the SHA-256 hash. |
| Visitor IP addresses | Not stored. The audit log keeps a 16-character keyed HMAC tag, which lets an administrator see whether two events came from one address but cannot be turned back into the address without the server secret. Addresses are used in memory for rate limits. |
| Card, UPI, bank details, PINs, OTPs | Never reach LOVELIT. They are entered in the payment provider's own window. |
| Payment webhook bodies | Not stored; only their SHA-256 and the ids needed to match them. |
| Picture details (camera, location, time) | Removed on upload. Every picture is decoded and re-encoded as WebP with orientation applied and metadata dropped; SVG is refused. |
| Wishes | Stored as the JSON document, in plain text in the database. Anyone with access to the database file can read them. There is no encryption at rest in the application; use disk encryption where you host it. |

Sessions last 180 days for guests and 30 days for accounts, extended at most once a day while in use. Expired sessions and expired shared pages are cleaned up every ten minutes.

### Deleting an account

Account deletion (Account page, asks for the password) does the following, in `eraseAccount` in `server/auth.ts`:

- every shared page of the person is revoked and its snapshot emptied, so links stop working and the content is gone from the database;
- every wish is marked deleted and its document emptied;
- uploaded pictures are marked deleted and their files removed from disk;
- finished videos are removed, carts and sessions deleted;
- the account row is kept but anonymised (email replaced with `deleted-<id>@invalid`, password hash invalidated, name cleared) and disabled.

**Financial records are kept**: orders, payments and entitlements stay, detached from any readable identity, because they may be needed for accounting. Check what your local law requires you to keep and delete.

Deleting an account does not delete copies in your own backups; they age out with the backups.

## Keeping development and production data apart

The database records the environment that created it (`meta.environment`). Opening a database with a server of the other kind stops with an explanation, so a development database, which may hold simulated payments, can never end up behind a production site. In production the server also refuses to open any database that contains simulated payments or simulated entitlements. Use a separate `DATA_DIR` for every environment.

## Backups and restore

Run this on the machine that holds the data, as often as you can afford to lose data:

```
npm run backup -- /path/to/backups
```

It writes a new folder `lovelit-backup-<date>Z` inside the one you give, containing the database, `media/`, `share-previews/` and a `backup.json` that lists what was saved. It is safe to run while the server is running: the database is copied with SQLite's `VACUUM INTO`, which takes a consistent snapshot, and it is copied before the pictures, so every picture that the snapshot refers to is already on disk. The copy is checked with SQLite's own integrity and foreign-key checks before the command reports success, and a backup is never written over an existing one or into the data folder.

What the copy does not contain: the settings and secrets (`.env`, `SESSION_SECRET`, payment keys), finished videos, and the web app. Keep settings in your secret store. The copy does contain personal data, session hashes and password hashes, so protect it like the live data and send it somewhere other than the same machine.

**To restore**:

1. Stop the server.
2. Move the current data folder aside (do not delete it yet).
3. Make a new empty data folder and copy these from the backup into it: the `lovelit.db` file, the `media` folder and the `share-previews` folder. Do not copy any `lovelit.db-wal` or `lovelit.db-shm` file from the old folder.
4. Start the server with the same `DATA_DIR`. Check `/api/health`, sign in, and open a shared link.

A restored database brings back its sessions as they were: people who were signed in stay signed in and guests keep their work. If you restore after a suspected break-in, also run `DELETE FROM sessions;` on the restored database, which signs everyone out (guests then lose access to what they made, so do this only when you have to).

What was actually tested: `tests/integration/backup.test.ts` makes a backup of a running server holding an account, a wish, a picture, a shared page and a paid order, starts a second server from the backup folder alone, and checks that the person can sign in, the picture is byte for byte the same, the shared link works at the same address and the order and unlocked pack are still there. That is a test of the tool on a small database, not a rehearsal on your server. Do a restore rehearsal on a spare machine before you rely on backups.

Backups taken while the server is writing can include a picture file that has no database row yet (an upload in progress); that is harmless.

## Looking at the data

You can read the database with any SQLite tool while the server runs. Work on a copy (a backup folder is ideal) rather than the live file, and never edit rows by hand in a live database; use Administration or the command line tool (`create-admin`, `reset-password`, `grant`) so the change is recorded in the activity log.

## Limits

- **One server process.** SQLite takes one writer at a time and the files are local. Run one copy of the server. Two copies sharing a network drive will corrupt the database.
- **Local uploads.** Pictures, previews and videos are files on the server's disk. Hosts with ephemeral disks (many container and serverless platforms) will lose them on every deploy unless you mount a persistent volume at `DATA_DIR`.
- **Size.** It is comfortable for a small to medium site. Each saved wish is a JSON document of up to about 1.8 MB and each shared page a snapshot of up to 8 MB, so the database grows with use. Nothing has been load tested beyond the test suite.
- **No encryption at rest in the application.**

## Moving to another database

Not implemented. If you need it, the work is contained but real:

- `server/db.ts` is the only place that talks to SQLite. Every route uses its `run`, `get`, `all` and `tx` methods with plain SQL.
- The schema uses a few SQLite-specific things you would translate: `INTEGER PRIMARY KEY AUTOINCREMENT`, `COLLATE NOCASE` on the email column, partial unique indexes (PostgreSQL has these too), `INSERT OR IGNORE` and `ON CONFLICT` upserts, and `datetime` values held as integers.
- The transaction helper is synchronous, and the payment pipeline relies on that to run without awaits inside a transaction. A network database means making these paths asynchronous and re-checking the pipeline's atomicity.
- Uploads, previews and videos would need an object store.
