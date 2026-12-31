-- AI apps (Claude, Gemini, ChatGPT) that people have connected to the album.
--
-- The sign-in library keeps its tokens in KV. These rows are what decides
-- whether a token still opens anything: every request looks its connection up
-- here first, so ending one works at once, everywhere.
--
-- This migration only adds; a site that does not know these tables ignores
-- them.
CREATE TABLE IF NOT EXISTS ai_connections (
  id           TEXT PRIMARY KEY,
  person_id    TEXT NOT NULL,      -- people.id; no row there, no access
  app_name     TEXT NOT NULL,      -- what the app calls itself
  app_host     TEXT NOT NULL,      -- where its access was sent, e.g. claude.ai
  can_add      INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  last_used_at INTEGER,
  ended_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ai_connections_person ON ai_connections(person_id);

-- What was added through an AI app, and through which connection. It bounds
-- what one person's app can add in a day, and finds it all again if something
-- has to be cleaned up.
CREATE TABLE IF NOT EXISTS ai_additions (
  item_id       TEXT PRIMARY KEY,  -- photos.id or comments.id
  kind          TEXT NOT NULL,     -- 'photo' or 'comment'
  connection_id TEXT NOT NULL,
  person_id     TEXT NOT NULL,
  created_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_additions_person ON ai_additions(person_id, kind, created_at);

-- One-time addresses an AI app can send one photo to. Only a hash is kept.
CREATE TABLE IF NOT EXISTS ai_upload_tickets (
  token_hash    TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL,
  caption       TEXT,
  expires_at    INTEGER NOT NULL,
  used_at       INTEGER
);

-- The admin's switch per person: 1 means no AI app under this name.
ALTER TABLE people ADD COLUMN ai_off INTEGER NOT NULL DEFAULT 0;
