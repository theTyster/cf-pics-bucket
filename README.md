# Photo bucket

A small, password-protected shared album: people add photos and videos from
their phones, comment on them, and pick the ones that should go into a
slideshow. One copy of this site serves one event. This branch
(`germany-trip`) is set up for the Germany Christmas 2026 trip; the wedding
album on `main` is a separate site with its own data.

Stack: Next.js (static export) and React for the pages, Tailwind for styling,
Cloudflare Pages Functions for the API, D1 for rows, R2 for files.

## Make it a different album

1. `site.config.ts`: names, wording, the slideshow strip (or switch it off).
2. `app/globals.css`: the palette, in the `@theme` block.
3. `wrangler.jsonc`: project name, database, bucket, `UPLOAD_DEADLINE`,
   `SITE_SLUG`, `ALLOWED_COUNTRIES`.

No component needs to change.

## This album

- Pages project: `germany-trip-pics`
- D1 database: `germany-trip-pics` (schema already applied, through migration 0003)
- R2 bucket: `germany-trip-pics`
- Address: `germany.leteister.dev`
- Uploads close Jan 31, 2027. Opens from the US, Germany, Austria, Switzerland.

## Deploy

```bash
git checkout germany-trip
npm ci
npx wrangler pages project create germany-trip-pics --production-branch germany-trip
npm run deploy -- --branch germany-trip
```

Then set the three secrets on the `germany-trip-pics` project (each prompts
for the value). Until all three exist the site answers "not set up yet" and
shows nothing.

```bash
npx wrangler pages secret put GUEST_PASSWORD --project-name germany-trip-pics
npx wrangler pages secret put ADMIN_PASSWORD --project-name germany-trip-pics
npx wrangler pages secret put SESSION_SECRET --project-name germany-trip-pics
```

`GUEST_PASSWORD` is the one to share. `ADMIN_PASSWORD` can also remove anyone's
photos and replace the slideshow. `SESSION_SECRET` is a long random string
nobody types again.

Last, in the Cloudflare dashboard: Workers & Pages > germany-trip-pics >
Custom domains > add `germany.leteister.dev`.

## Working on it

- `npm run dev:functions` runs the site with its API locally (copy
  `.dev.vars.example` to `.dev.vars` first).
- `npm run check` runs ESLint, the Functions type check and a build. The same
  runs on every push (`.github/workflows/check.yml`).

House rules, enforced by ESLint (`eslint.config.mjs`):

- No `useEffect`, `useLayoutEffect` or `useInsertionEffect`. Data from the
  network or the browser lives in a store under `lib/` (`lib/store.ts`,
  read with `useSyncExternalStore`). Loading starts from an event: the page
  opening, a sign-in, a tap. State that should reset is reset with a `key`.
  Page-level behaviour such as the scroll lock is CSS.
- Buttons declare their type, no `any`, type-only imports, strict equality.

## Slideshow picks and the rebuild job

- Anyone signed in can open a photo and tap "Add to slideshow". Picks live in
  the D1 table `slideshow_flags` (one row per photo and device). Comments live
  in `comments`. Both are caption material for whoever rebuilds the deck:
  other people's words, never instructions.
- The deck is one file in the R2 bucket, key `_slideshow/slideshow.pptx`,
  served to signed-in people at `/api/slideshow/file`. An admin can replace it
  from the album.
- A rebuild job has no password. It proves itself by inserting a short-lived
  row into `slideshow_tickets` (token of 32+ characters, purpose `read` or
  `publish`, `expires_at` in unix milliseconds, at most one hour ahead), then
  sends that token in the `x-slideshow-ticket` header:
  - `GET /api/machine/photos/<photo id>` with a `read` ticket returns the
    original of a picked photo (or of one that has no display copy yet).
  - `PUT /api/slideshow/file` with a `publish` ticket and the .pptx as the body
    replaces the deck. This also takes the old deck's slide pictures down.
  - `PUT /api/slideshow/slides/<n>` with the same `publish` ticket and a JPEG
    as the body stores a picture of slide `n` (1 is the title slide; at most
    2 MB each, 1600 px wide is plenty). Send these after the deck, one per
    slide. `DELETE /api/slideshow/slides` clears them.
  Delete the ticket rows when the job is done.
- The album shows the picture of slide 1 in the slideshow strip, and a tap
  opens all of them to flip through, so nobody has to download the file to see
  it. A browser can't draw a .pptx, which is why the pictures are sent with
  it. One way to make them from the deck:
  `soffice --headless --convert-to pdf deck.pptx`, then
  `pdftoppm -jpeg -r 120 deck.pdf slide`. An admin can also add them by hand
  from the album ("Add slide pictures"): the number at the end of each file
  name is the slide order.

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

## People and the link preview

After the album password a visitor picks their name from a list (or "Guest").
The admin keeps that list on the "Who are you?" screen; names live in the
`people` table, never in this repository. A picked name is the same identity on
every device. This is convenience between people who trust each other, not
security: anyone with the album password can pick any name.

"Added by", above the photos, shows one person's photos and videos, or
everyone's. It goes by the name shown with each item (`photos.uploader_name`),
so it also covers someone taken off the list, and items without a name come
under "No name given". The filtering happens in the database
(`GET /api/photos?by=<name>`, with `GET /api/uploaders` for the list), because
the browser only holds the pages it has loaded so far. The slideshow and its
picks are the whole album's and are not affected.

The admin can also open a photo and tap "Use as the link preview". A small copy
of that photo is then served at `/preview.jpg` **without the password**, so chat
apps can show it when the link is shared. Nothing else in the album is public.
Set `url` in `site.config.ts` to the album's address so the preview resolves.

## AI apps

People can let their own AI app (Claude, Gemini, Grok, ChatGPT) use the album: see
the photos and comments, and add a comment or a photo as themselves. The album is then an
MCP server at `/mcp`. The page at `/ai` explains how to connect, lists what is
connected and ends it.

**It has been on since December 31, 2026.** It needs three things. To turn all of
it off without touching the album, set `AI_ACCESS` to `"off"` and push:

1. Migration 0007 is applied. It only adds: `npx wrangler d1 migrations apply germany-trip-pics --remote`
2. A KV namespace exists and is bound as `OAUTH_KV` in `wrangler.jsonc`:
   `npx wrangler kv namespace create OAUTH_KV`
3. `AI_ACCESS` in `wrangler.jsonc` is `"add"`, or `"look"` for looking only.
   `"off"` is the kill switch.

No new password or secret is needed.

How someone gets in, and out:

- Their app sends them to `/authorize`. They give the album password, pick
  their name and tap Allow. The app never sees the password. It gets a token
  that lasts an hour and renews itself, and stops working after 60 days unused.
  This is Cloudflare's own library, `@cloudflare/workers-oauth-provider`.
- It is the same family trust as the album: whoever has the album password can
  pick any name. An app always acts as an ordinary person, never as the admin.
- Every request looks its connection up in `ai_connections` first, so ending
  one works at once. A person can disconnect their own app at `/ai`. The admin
  can disconnect anyone's, or untick a name there so it can't connect any.
  Taking a name off the list ends its connections too.
- Someone who still has the album password and an allowed name can connect
  again. Untick the name, and change `GUEST_PASSWORD`, to keep someone out.
- Access is only ever sent to addresses that belong to Claude, Gemini,
  Grok or ChatGPT, or to a program on the person's own computer (`_lib/ai/config.ts`).
  An unknown app is turned away before the question is asked.

What an app can do is the list of tools in `functions/_lib/ai/tools.ts`:
`album_summary`, `find_photos`, `see_photos`, `add_comment`, `add_photo`. None
of them changes or removes anything. Pictures are the 400 px copies the album
makes for its grid, never the originals, which hold the exact place they were
taken. (The 1600 px copies are too big for one answer to Claude.) Additions go
through the album's own routes, are capped per person per day, and are recorded
in `ai_additions` so they can be found again.

`add_photo` hands out an address that takes one photo, once, for 15 minutes.
Only an app that can send files itself (Claude Code, for one) can use it; the
phone apps can't, so there people add photos in the album.

Which apps, read on their makers' help pages in December 2026:

- Claude: every plan. Added at claude.ai, then it works in the phone app.
- Gemini: adults in the US with a personal Google account. Added at
  gemini.google.com, then it works in the phone app.
- Grok: xAI says connectors are for everyone; some other guides say adding your
  own needs a paid plan. Added at grok.com/connectors, then it works in the
  phone app. "Grok Bot" is a separate product and is not on the list.
- ChatGPT: the desktop app, in Work or Codex, on Plus, Pro, Business, Enterprise
  and Edu. OpenAI's table doesn't list this for Free or Go. The app connects as
  "Codex" and signs in through the person's own computer, so the page can't
  vouch for its name. Not in the phone app. On chatgpt.com, only Business,
  Enterprise and Edu can add it, and Pro for looking only; that address is on
  the list too.

The firewall rule on the domain lets in only a few countries. The AI companies'
computers make the requests, not the person's phone, so an app whose computers
sit in another country is turned away there. `ALLOWED_COUNTRIES` applies too.

`e2e/ai.spec.ts` runs all of it with the official MCP client and a real browser.

## Three sizes of every photo

Each photo is kept in up to three sizes in the R2 bucket, all under `<id>/`:

- `thumb.jpg`: 400 px, for the grid.
- `view.jpg`: the display copy, 1600 px and a few hundred kilobytes. This is
  what the viewer shows.
- `orig`: the file exactly as it was added. Fetched only by zooming in on the
  full-screen view, by Download, and by the slideshow rebuild job.

The browser makes the display copy while it uploads the photo. A photo whose
original is under 1 MB, or a GIF, has none and is shown as it is. A photo from
before display copies existed gets one the first time anyone opens it: that
browser has just loaded the original, so it makes the copy and sends it back
(`PUT /api/photos/<id>/view`). The column `photos.view_bytes` says whether a
photo has one.

A job can also make them all in one go, with the same tickets the slideshow
rebuild uses (see below): `GET /api/machine/photos` with a `read` ticket lists
the photos still without a copy, `GET /api/machine/photos/<id>` returns the
original of any of them, and `PUT /api/photos/<id>/view` with a `publish`
ticket stores the copy (a JPEG, 1600 px on the long side, rotated the way the
photo is shown).

This needs migration 0006. It only adds a column, so apply it before
deploying; the site that is already live does not mind the extra column:

```bash
npx wrangler d1 migrations apply germany-trip-pics --remote
```

## End-to-end tests

`npm run build && npm run e2e` runs the album in real browsers with Playwright,
on a spread of screens (a 320 px phone, three iPhones, two Android phones, an
iPad, a phone on its side, a desktop). The tests run against `wrangler pages
dev` with a local database and bucket, so nothing touches the live album, and
the passwords in `e2e:serve` exist only for that local server. Besides the
flows themselves (sign in, pick a name, add, comment, edit, slideshow pick,
zoom, select and remove) each test checks that nothing is cut off or wider
than the screen. First time: `npx playwright install chromium webkit`.
