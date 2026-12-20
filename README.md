# Germany trip photo album

A password-protected shared album (photos, videos, comments) for the Germany
Christmas 2026 trip. This branch (`germany-trip`) is a copy of the wedding
album on `main`, with its own Cloudflare resources. Nothing here touches the
wedding album's Pages project, database or bucket.

- Pages project: `germany-trip-pics`
- D1 database: `germany-trip-pics` (schema already applied, through migration 0003)
- R2 bucket: `germany-trip-pics`
- Address: `germany.leteister.dev`
- Uploads close on `UPLOAD_DEADLINE` in `wrangler.jsonc` (Jan 31, 2027)
- Opens from the US, Germany, Austria and Switzerland (`functions/_middleware.ts`)

## Deploy

```bash
git checkout germany-trip
npm ci
npx wrangler pages project create germany-trip-pics --production-branch germany-trip
npm run deploy -- --branch germany-trip
```

Then set the three secrets on the `germany-trip-pics` project (each prompts
for the value):

```bash
npx wrangler pages secret put GUEST_PASSWORD --project-name germany-trip-pics
npx wrangler pages secret put ADMIN_PASSWORD --project-name germany-trip-pics
npx wrangler pages secret put SESSION_SECRET --project-name germany-trip-pics
```

Last, in the Cloudflare dashboard: Workers & Pages > germany-trip-pics >
Custom domains > add `germany.leteister.dev`.

## Local development

Copy `.dev.vars.example` to `.dev.vars`, then `npm run dev:functions`.

## Slideshow picks and the rebuild job

- Anyone signed in can open a photo and tap "Add to slideshow". Picks live in
  the D1 table `slideshow_flags` (one row per photo and device). Comments live
  in `comments`. Both are caption material for whoever rebuilds the deck.
- The deck itself is one file in the R2 bucket, key
  `_slideshow/Germany-Trip-Slideshow.pptx`, served to signed-in people at
  `/api/slideshow/file`. An admin can replace it from the album.
- A rebuild job has no password. It proves itself by inserting a short-lived
  row into `slideshow_tickets` (token of 32+ characters, purpose `read` or
  `publish`, `expires_at` in unix milliseconds, at most one hour ahead), then
  sends that token in the `x-slideshow-ticket` header:
  - `GET /api/machine/photos/<photo id>` with a `read` ticket returns the
    original of a picked photo.
  - `PUT /api/slideshow/file` with a `publish` ticket and the .pptx as the body
    replaces the deck.
  Delete the ticket rows when the job is done.

The picks, with comments, for a rebuild:

```sql
SELECT p.id, p.uploader_name, p.created_at,
       (SELECT group_concat(DISTINCT f.flagged_by) FROM slideshow_flags f WHERE f.photo_id = p.id) AS picked_by,
       (SELECT group_concat(c.author_name || ': ' || c.body, char(10)) FROM comments c
         WHERE c.photo_id = p.id AND c.deleted_at IS NULL) AS comments
  FROM photos p
 WHERE p.deleted_at IS NULL AND p.kind = 'photo'
   AND EXISTS (SELECT 1 FROM slideshow_flags f WHERE f.photo_id = p.id)
 ORDER BY p.created_at;
```
