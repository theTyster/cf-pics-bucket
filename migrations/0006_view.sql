-- A photo's display copy: a 1600px JPEG the viewer shows instead of the
-- original, which only loads when someone zooms in or downloads.
--
-- `view_bytes` is the size of that copy in R2 (`<id>/view.jpg`), and NULL
-- means there is none: the photo is small enough to be shown as it is, or it
-- was stored before display copies existed and nobody has opened it since.
-- Kept apart from `bytes`, which stays the size of what a download fetches.
ALTER TABLE photos ADD COLUMN view_bytes INTEGER;
