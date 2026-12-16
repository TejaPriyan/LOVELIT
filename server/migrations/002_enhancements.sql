-- LOVELIT schema, version 2: scheduled countdown unlock, optional passcode protection,
-- and recipient thank-you replies / keepsake reactions on shared wishes.

ALTER TABLE publications ADD COLUMN unlock_at INTEGER;
ALTER TABLE publications ADD COLUMN passcode_hint TEXT NOT NULL DEFAULT '';
ALTER TABLE publications ADD COLUMN passcode_hash TEXT;

CREATE TABLE publication_replies (
  id             TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  sender_name    TEXT NOT NULL DEFAULT '',
  reaction       TEXT NOT NULL CHECK (reaction IN ('heart', 'smile', 'tears', 'keepsake')),
  message        TEXT NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL
);
CREATE INDEX publication_replies_pub ON publication_replies(publication_id, created_at DESC);
