import type { Env } from "./env";

// The one slideshow file. The underscore prefix keeps it clear of the
// `${uuid}/` prefixes that photos and videos live under.
export const SLIDESHOW_KEY = "_slideshow/slideshow.pptx";

// Falls back to a plain name so a missing var never breaks a download.
export function siteSlug(env: Env): string {
  const slug = (env.SITE_SLUG ?? "").trim().replace(/[^a-z0-9-]/gi, "");
  return slug || "album";
}

export function slideshowFilename(env: Env): string {
  return `${siteSlug(env)}-slideshow.pptx`;
}
export const SLIDESHOW_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
// Under Cloudflare's 100 MB request cap, with room to spare.
export const MAX_SLIDESHOW_BYTES = 90 * 1024 * 1024;

export const TICKET_HEADER = "x-slideshow-ticket";
const MAX_TICKET_LIFETIME_MS = 60 * 60 * 1000;
const MIN_TICKET_LENGTH = 32;

// The secrets are set by hand after the first deploy. Until all three exist the
// album must stay shut: a missing SESSION_SECRET would otherwise sign sessions
// with an empty key.
export function isConfigured(env: Env): boolean {
  return Boolean(env.GUEST_PASSWORD && env.ADMIN_PASSWORD && env.SESSION_SECRET);
}

export async function hasValidTicket(
  request: Request,
  env: Env,
  purpose: "read" | "publish"
): Promise<boolean> {
  const token = request.headers.get(TICKET_HEADER) ?? "";
  if (token.length < MIN_TICKET_LENGTH) return false;
  const row = await env.DB.prepare(`SELECT purpose, expires_at FROM slideshow_tickets WHERE token = ?`)
    .bind(token)
    .first<{ purpose: string; expires_at: number }>();
  if (!row || row.purpose !== purpose) return false;
  const now = Date.now();
  return row.expires_at > now && row.expires_at <= now + MAX_TICKET_LIFETIME_MS;
}
