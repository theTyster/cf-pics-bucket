import { site } from "../../../site.config";
import type { Env } from "../env";
import { thumbKey, viewKey } from "../media";

// Reading the album for an AI app: its own queries, because an app asks other
// questions than the album page does ("what did Aunt May add on the 23rd?").

const DAY_MS = 24 * 60 * 60 * 1000;

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: site.timeZone,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function when(ms: number): string {
  return clock.format(ms);
}

/** Midnight at the album's place on a calendar day written YYYY-MM-DD. */
export function startOfDay(day: string): number {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const zone = new Intl.DateTimeFormat("en-US", { timeZone: site.timeZone, timeZoneName: "longOffset" })
    .formatToParts(utc)
    .find((part) => part.type === "timeZoneName")?.value;
  const offset = /^GMT([+-])(\d{2}):(\d{2})$/.exec(zone ?? "");
  if (!offset) return utc;
  const minutes = Number(offset[2]) * 60 + Number(offset[3]);
  return utc - (offset[1] === "-" ? -1 : 1) * minutes * 60 * 1000;
}

export interface PhotoFilter {
  fromDay?: string;
  toDay?: string;
  addedBy?: string;
  words?: string;
  slideshowOnly?: boolean;
  oldestFirst?: boolean;
  limit: number;
  cursor?: string;
}

export interface FoundPhoto {
  id: string;
  kind: "photo" | "video";
  taken: string;
  added_by: string | null;
  slideshow_picks: number;
  comments: { by: string; text: string }[];
}

interface FoundRow {
  id: string;
  kind: string;
  taken_at: number;
  uploader_name: string | null;
  picks: number;
}

const VISIBLE = "p.deleted_at IS NULL AND p.status = 'ready'";
const PICKS = "(SELECT COUNT(*) FROM slideshow_flags f WHERE f.photo_id = p.id)";

// Text someone typed, made safe to sit inside a LIKE pattern.
function pattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export async function findPhotos(
  env: Env,
  filter: PhotoFilter
): Promise<{ total: number; photos: FoundPhoto[]; nextCursor: string | null }> {
  const where = [VISIBLE];
  const params: (string | number)[] = [];
  if (filter.fromDay) {
    where.push("p.taken_at >= ?");
    params.push(startOfDay(filter.fromDay));
  }
  if (filter.toDay) {
    // Up to where the next day begins.
    where.push("p.taken_at < ?");
    const next = new Date(Date.parse(`${filter.toDay}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
    params.push(startOfDay(next));
  }
  if (filter.addedBy) {
    where.push("p.uploader_name LIKE ? ESCAPE '\\'");
    params.push(pattern(filter.addedBy));
  }
  if (filter.words) {
    where.push(
      "EXISTS (SELECT 1 FROM comments c WHERE c.photo_id = p.id AND c.deleted_at IS NULL AND c.body LIKE ? ESCAPE '\\')"
    );
    params.push(pattern(filter.words));
  }
  if (filter.slideshowOnly) where.push(`${PICKS} > 0`);

  const total = await env.DB.prepare(`SELECT COUNT(*) AS total FROM photos p WHERE ${where.join(" AND ")}`)
    .bind(...params)
    .first<{ total: number }>();

  const [before, direction] = filter.oldestFirst ? [">", "ASC"] : ["<", "DESC"];
  const cursor = /^(\d+):([\w-]+)$/.exec(filter.cursor ?? "");
  if (cursor) {
    where.push(`(p.taken_at ${before} ? OR (p.taken_at = ? AND p.id ${before} ?))`);
    params.push(Number(cursor[1]), Number(cursor[1]), cursor[2]);
  }

  const { results } = await env.DB.prepare(
    `SELECT p.id, p.kind, p.taken_at, p.uploader_name, ${PICKS} AS picks
       FROM photos p
      WHERE ${where.join(" AND ")}
      ORDER BY p.taken_at ${direction}, p.id ${direction}
      LIMIT ?`
  )
    .bind(...params, filter.limit)
    .all<FoundRow>();

  const comments = await commentsFor(
    env,
    results.map((row) => row.id)
  );
  const last = results[results.length - 1];
  return {
    total: total?.total ?? 0,
    photos: results.map((row) => describe(row, comments)),
    nextCursor: last && results.length === filter.limit ? `${last.taken_at}:${last.id}` : null,
  };
}

function describe(row: FoundRow, comments: Map<string, { by: string; text: string }[]>): FoundPhoto {
  return {
    id: row.id,
    kind: row.kind === "video" ? "video" : "photo",
    taken: when(row.taken_at),
    added_by: row.uploader_name,
    slideshow_picks: row.picks,
    comments: comments.get(row.id) ?? [],
  };
}

async function commentsFor(env: Env, ids: string[]): Promise<Map<string, { by: string; text: string }[]>> {
  const found = new Map<string, { by: string; text: string }[]>();
  if (ids.length === 0) return found;
  const { results } = await env.DB.prepare(
    `SELECT photo_id, author_name, body FROM comments
      WHERE deleted_at IS NULL AND photo_id IN (${ids.map(() => "?").join(", ")})
      ORDER BY created_at ASC`
  )
    .bind(...ids)
    .all<{ photo_id: string; author_name: string; body: string }>();
  for (const row of results) {
    const list = found.get(row.photo_id) ?? [];
    list.push({ by: row.author_name, text: row.body });
    found.set(row.photo_id, list);
  }
  return found;
}

export async function photosById(env: Env, ids: string[]): Promise<FoundPhoto[]> {
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.kind, p.taken_at, p.uploader_name, ${PICKS} AS picks
       FROM photos p WHERE ${VISIBLE} AND p.id IN (${ids.map(() => "?").join(", ")})`
  )
    .bind(...ids)
    .all<FoundRow>();
  const comments = await commentsFor(
    env,
    results.map((row) => row.id)
  );
  const byId = new Map(results.map((row) => [row.id, describe(row, comments)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function summarize(env: Env) {
  const totals = await env.DB.prepare(
    `SELECT COUNT(*) AS items, COALESCE(SUM(p.kind = 'video'), 0) AS videos,
            MIN(p.taken_at) AS first, MAX(p.taken_at) AS last,
            (SELECT COUNT(*) FROM comments c WHERE c.deleted_at IS NULL) AS comments
       FROM photos p WHERE ${VISIBLE}`
  ).first<{ items: number; videos: number; first: number | null; last: number | null; comments: number }>();
  const { results } = await env.DB.prepare(
    `SELECT COALESCE(p.uploader_name, 'No name given') AS name, COUNT(*) AS items
       FROM photos p WHERE ${VISIBLE} GROUP BY 1 ORDER BY items DESC, name`
  ).all<{ name: string; items: number }>();
  return {
    photos: (totals?.items ?? 0) - (totals?.videos ?? 0),
    videos: totals?.videos ?? 0,
    comments: totals?.comments ?? 0,
    first_taken: totals?.first ? when(totals.first) : null,
    last_taken: totals?.last ? when(totals.last) : null,
    added_by: results,
  };
}

/** The picture type from a file's first bytes; null for anything an AI app could not show. */
function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57) return "image/webp";
  return null;
}

// Only the copies the album makes: the 400 px thumbnail, or the 1600 px one it
// shows full screen. Never the original, which a phone writes the exact place
// it was taken into; the copies are redrawn and carry none of that.
export async function loadPicture(
  env: Env,
  id: string,
  size: "small" | "large",
  maxBytes: number
): Promise<{ bytes: Uint8Array; mimeType: string; size: "small" | "large" } | null> {
  if (size === "large") {
    const head = await env.PHOTOS.head(viewKey(id));
    if (head && head.size <= maxBytes) {
      const picture = await read(env, viewKey(id));
      if (picture) return { ...picture, size: "large" };
    }
  }
  const head = await env.PHOTOS.head(thumbKey(id));
  if (!head || head.size > maxBytes) return null;
  const picture = await read(env, thumbKey(id));
  return picture && { ...picture, size: "small" };
}

async function read(env: Env, key: string): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  const object = await env.PHOTOS.get(key);
  if (!object) return null;
  const bytes = new Uint8Array(await object.arrayBuffer());
  const mimeType = pictureType(bytes);
  return mimeType ? { bytes, mimeType } : null;
}
