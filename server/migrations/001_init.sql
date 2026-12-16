-- LOVELIT schema, version 1. SQLite (node:sqlite). Amounts are integer paise everywhere.

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- A principal is whoever owns content: an anonymous guest (cookie only) or a registered user.
CREATE TABLE principals (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('guest', 'user')),
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE users (
  principal_id  TEXT PRIMARY KEY REFERENCES principals(id) ON DELETE CASCADE,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL DEFAULT '',
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at    INTEGER NOT NULL,
  disabled_at   INTEGER
);

-- Only a hash of the session token is stored, so a leaked database cannot be replayed as cookies.
CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL REFERENCES principals(id) ON DELETE CASCADE,
  csrf         TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  user_agent   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX sessions_principal ON sessions(principal_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE projects (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES principals(id),
  title       TEXT NOT NULL,
  occasion    TEXT NOT NULL,
  mode        TEXT NOT NULL,
  doc         TEXT NOT NULL,
  rev         INTEGER NOT NULL DEFAULT 1,
  template_id TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER
);
CREATE INDEX projects_owner ON projects(owner_id, updated_at DESC);

-- Uploaded pictures. Private to their owner until a publication that uses them is active.
CREATE TABLE media (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL REFERENCES principals(id),
  mime       TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  sha256     TEXT NOT NULL,
  file       TEXT NOT NULL,
  thumb_file TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX media_owner ON media(owner_id);

CREATE TABLE publications (
  id             TEXT PRIMARY KEY,
  public_id      TEXT NOT NULL UNIQUE,
  project_id     TEXT NOT NULL REFERENCES projects(id),
  owner_id       TEXT NOT NULL REFERENCES principals(id),
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL CHECK (status IN ('active', 'unpublished', 'revoked', 'expired')),
  snapshot       TEXT NOT NULL,
  preview_file   TEXT,
  version        INTEGER NOT NULL DEFAULT 1,
  created_at     INTEGER NOT NULL,
  published_at   INTEGER NOT NULL,
  expires_at     INTEGER,
  unpublished_at INTEGER,
  revoked_at     INTEGER,
  revoked_by     TEXT,
  revoked_reason TEXT,
  views          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX publications_project ON publications(project_id);
CREATE INDEX publications_owner ON publications(owner_id);

CREATE TABLE publication_media (
  publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  media_id       TEXT NOT NULL REFERENCES media(id),
  PRIMARY KEY (publication_id, media_id)
);

-- Shop ------------------------------------------------------------------------------------------

-- The only source of prices. The browser never sends or decides an amount.
CREATE TABLE products (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  blurb         TEXT NOT NULL,
  price_paise   INTEGER NOT NULL CHECK (price_paise >= 0 AND price_paise <= 100000000),
  currency      TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  category      TEXT NOT NULL CHECK (category IN ('flowers', 'envelopes', 'animations', 'templates', 'bundle')),
  collections   TEXT NOT NULL,           -- JSON array of collection ids this product unlocks (the asset references)
  preview_asset TEXT,                    -- asset or template id used as the card picture
  license       TEXT NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE cart_items (
  principal_id TEXT NOT NULL REFERENCES principals(id) ON DELETE CASCADE,
  product_id   TEXT NOT NULL REFERENCES products(id),
  added_at     INTEGER NOT NULL,
  PRIMARY KEY (principal_id, product_id)
);

CREATE TABLE orders (
  id           TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL REFERENCES principals(id),
  status       TEXT NOT NULL CHECK (status IN ('created', 'pending', 'paid', 'failed', 'cancelled', 'refunded')),
  total_paise  INTEGER NOT NULL CHECK (total_paise >= 0),
  currency     TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  paid_at      INTEGER,
  receipt_no   TEXT UNIQUE
);
CREATE INDEX orders_principal ON orders(principal_id, created_at DESC);

CREATE TABLE order_items (
  order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  TEXT NOT NULL,
  name        TEXT NOT NULL,
  price_paise INTEGER NOT NULL,
  collections TEXT NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

CREATE TABLE payments (
  id                   TEXT PRIMARY KEY,
  order_id             TEXT NOT NULL REFERENCES orders(id),
  provider             TEXT NOT NULL,
  provider_order_ref   TEXT,
  provider_payment_ref TEXT,
  amount_paise         INTEGER NOT NULL,
  currency             TEXT NOT NULL,
  status               TEXT NOT NULL CHECK (status IN ('created', 'captured', 'failed', 'refunded')),
  simulated            INTEGER NOT NULL DEFAULT 0,
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL,
  captured_at          INTEGER
);
CREATE UNIQUE INDEX payments_provider_ref ON payments(provider, provider_order_ref) WHERE provider_order_ref IS NOT NULL;
CREATE INDEX payments_order ON payments(order_id);
-- Every verified provider event is recorded once. The unique key is what makes webhook
-- delivery idempotent: a replayed event cannot grant anything twice.
CREATE TABLE payment_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  provider       TEXT NOT NULL,
  event_id       TEXT NOT NULL,
  type           TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  received_at    INTEGER NOT NULL,
  outcome        TEXT NOT NULL,
  UNIQUE (provider, event_id)
);

CREATE TABLE entitlements (
  id           TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL REFERENCES principals(id),
  collection_id TEXT NOT NULL,
  product_id   TEXT,
  order_id     TEXT,
  source       TEXT NOT NULL DEFAULT 'purchase' CHECK (source IN ('purchase', 'admin', 'simulated')),
  granted_at   INTEGER NOT NULL,
  revoked_at   INTEGER
);
-- at most one active entitlement per person per collection: a duplicate grant cannot exist
CREATE UNIQUE INDEX entitlements_active ON entitlements(principal_id, collection_id) WHERE revoked_at IS NULL;

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL,
  actor_id    TEXT,
  actor_role  TEXT,
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  detail      TEXT,
  ip_hash     TEXT
);
CREATE INDEX audit_at ON audit_log(at DESC);

CREATE TABLE render_jobs (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id),
  owner_id    TEXT NOT NULL REFERENCES principals(id),
  status      TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
  progress    REAL NOT NULL DEFAULT 0,
  width       INTEGER NOT NULL,
  height      INTEGER NOT NULL,
  fps         INTEGER NOT NULL,
  file        TEXT,
  bytes       INTEGER,
  duration_ms INTEGER,
  error       TEXT,
  created_at  INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX render_owner ON render_jobs(owner_id, created_at DESC);
