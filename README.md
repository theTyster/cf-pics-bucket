# Germany trip photo album

A password-protected shared album (photos, videos, comments) for the Germany
Christmas 2026 trip. This branch (`germany-trip`) is a copy of the wedding
album on `main`, with its own Cloudflare resources. Nothing here touches the
wedding album's Pages project, database or bucket.

- Pages project: `germany-trip-pics`
- D1 database: `germany-trip-pics` (schema already applied)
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
