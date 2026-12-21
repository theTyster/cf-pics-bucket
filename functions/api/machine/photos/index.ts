import type { Env } from "../../../_lib/env";
import { json, errorJson } from "../../../_lib/json";
import { hasValidTicket } from "../../../_lib/slideshow";

// The photos still without a display copy, for the job that makes them: each
// one's id, the size the album has on record, and what kind of file it is, so
// the job can tell which ones want a copy and check what it opens. 'read'
// ticket only.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await hasValidTicket(request, env, "read"))) return errorJson("Not allowed", 403);
  const { results } = await env.DB.prepare(
    `SELECT id, width, height, bytes, mime_type AS mimeType FROM photos
      WHERE deleted_at IS NULL AND status = 'ready' AND kind = 'photo' AND view_bytes IS NULL
      ORDER BY taken_at DESC, id DESC`
  ).all<{ id: string; width: number; height: number; bytes: number; mimeType: string | null }>();
  return json({ photos: results });
};
