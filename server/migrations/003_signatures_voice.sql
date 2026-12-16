-- LOVELIT schema, version 3: voice note greetings and group card signing ("Pass the Card").

CREATE TABLE IF NOT EXISTS voice_notes (
  id         TEXT PRIMARY KEY,
  owner_id   TEXT NOT NULL REFERENCES principals(id),
  file       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS voice_notes_owner ON voice_notes(owner_id);

CREATE TABLE IF NOT EXISTS publication_signatures (
  id             TEXT PRIMARY KEY,
  publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  signer_name    TEXT NOT NULL,
  sticker        TEXT NOT NULL DEFAULT 'heart' CHECK (sticker IN ('heart', 'flower', 'star', 'party', 'sparkle')),
  message        TEXT NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS publication_signatures_pub ON publication_signatures(publication_id, created_at);

ALTER TABLE publications ADD COLUMN allow_signing INTEGER NOT NULL DEFAULT 0;
ALTER TABLE publications ADD COLUMN sign_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS publications_sign_token ON publications(sign_token) WHERE sign_token IS NOT NULL;
