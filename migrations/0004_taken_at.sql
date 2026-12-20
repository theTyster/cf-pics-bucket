-- The album is ordered by when a photo was taken, not when it was uploaded.
--
-- `taken_at` is what the feed sorts on and is never null: it starts as the
-- upload time and is replaced by the capture time when one is known.
-- `taken_source` says where the value came from: 'exif' (read from the file),
-- 'file' (the file's own date, sent by the browser), 'upload' (nothing better
-- was found). NULL marks a photo stored before this existed whose file has not
-- been looked at yet; the feed endpoint works through those a few at a time.
ALTER TABLE photos ADD COLUMN taken_at     INTEGER;
ALTER TABLE photos ADD COLUMN taken_source TEXT;
UPDATE photos SET taken_at = created_at WHERE taken_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_photos_taken ON photos(taken_at DESC, id DESC);
