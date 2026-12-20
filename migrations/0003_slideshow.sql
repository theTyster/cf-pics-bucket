-- "Put this one in the slideshow." One row per (photo, device), so several
-- people can put the same photo forward and each can take their own pick back.
CREATE TABLE IF NOT EXISTS slideshow_flags (
  photo_id    TEXT NOT NULL REFERENCES photos(id),
  uploader_id TEXT NOT NULL,          -- device cookie of whoever flagged it
  flagged_by  TEXT,                   -- their name, if they have given one
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (photo_id, uploader_id)
);

-- Short-lived tickets for the job that rebuilds the slideshow. A ticket only
-- exists if someone with write access to this database inserted it, so the
-- database itself is the credential: nothing long-lived is stored anywhere.
--   purpose 'read'    -> may download flagged photos
--   purpose 'publish' -> may replace the slideshow file
-- The site refuses a ticket that is expired or valid for more than an hour.
CREATE TABLE IF NOT EXISTS slideshow_tickets (
  token      TEXT PRIMARY KEY,
  purpose    TEXT NOT NULL,
  expires_at INTEGER NOT NULL         -- unix milliseconds
);
