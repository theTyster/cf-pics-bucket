-- The people an album is for. After the password, a visitor picks their name
-- from this list (or "Guest"); what they add is then theirs on any device.
-- Kept in the database, not in the code, so names never sit in the repository.
CREATE TABLE IF NOT EXISTS people (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at INTEGER NOT NULL
);
