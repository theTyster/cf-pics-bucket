import type { Env } from "./env";

// The one slideshow file. The underscore prefix keeps it clear of the
// `${uuid}/` prefixes that photos and videos live under.
export const SLIDESHOW_KEY = "_slideshow/slideshow.pptx";

// What a slideshow download token is signed for. A photo's token is signed for
// that photo's id; this stands in the same place, and no photo id looks like it.
export const SLIDESHOW_DOWNLOAD_ID = "_slideshow";

// Falls back to a plain name so a missing var never breaks a download.
// A picture of each slide, so the album can show the deck without anyone
// downloading it. Slide 1 is the title slide. Keys sort in slide order.
export const SLIDES_PREFIX = "_slideshow/slides/";
export const MAX_SLIDES = 150;
export const MAX_SLIDE_BYTES = 2 * 1024 * 1024;

export function slideKey(n: number): string {
  return `${SLIDES_PREFIX}${String(n).padStart(3, "0")}.jpg`;
}

// The slide number from a path segment, or null when it isn't one.
export function parseSlideNumber(raw: string | string[] | undefined): number | null {
  const text = Array.isArray(raw) ? raw[0] : raw;
  if (!text || !/^\d{1,3}$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 && n <= MAX_SLIDES ? n : null;
}

export interface SlideList {
  numbers: number[];
  // Changes whenever the pictures do, so browsers fetch the new ones.
  version: number;
}

export async function listSlides(env: Env): Promise<SlideList> {
  const listed = await env.PHOTOS.list({ prefix: SLIDES_PREFIX, limit: 1000 });
  const numbers: number[] = [];
  let version = 0;
  for (const object of listed.objects) {
    const match = /(\d{3})\.jpg$/.exec(object.key);
    if (!match) continue;
    numbers.push(Number(match[1]));
    version = Math.max(version, object.uploaded.getTime());
  }
  numbers.sort((a, b) => a - b);
  return { numbers, version };
}

// Slide pictures belong to one deck. When the deck changes they go, so the
// album never shows pictures of a deck that is no longer the one on offer.
export async function clearSlides(env: Env): Promise<void> {
  const listed = await env.PHOTOS.list({ prefix: SLIDES_PREFIX, limit: 1000 });
  const keys = listed.objects.map((object) => object.key);
  if (keys.length > 0) await env.PHOTOS.delete(keys);
}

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
