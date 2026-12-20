import type { Env } from "../../../_lib/env";
import { getSession, nameFor } from "../../../_lib/session";
import { json, errorJson } from "../../../_lib/json";
import { routeParam } from "../../../_lib/media";

async function flagState(db: D1Database, id: string, uid: string) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(uploader_id = ?), 0) AS mine
         FROM slideshow_flags WHERE photo_id = ?`
    )
    .bind(uid, id)
    .first<{ total: number; mine: number }>();
  return { flagged: (row?.mine ?? 0) > 0, flagCount: row?.total ?? 0 };
}

// Put a photo forward for the trip slideshow.
export const onRequestPut: PagesFunction<Env, "id"> = async ({ params, request, env, data }) => {
  const session = getSession(data);
  const id = routeParam(params.id);

  const photo = await env.DB.prepare(
    `SELECT kind FROM photos WHERE id = ? AND deleted_at IS NULL AND status = 'ready'`
  )
    .bind(id)
    .first<{ kind: string }>();
  if (!photo) return errorJson("Photo not found", 404);
  if (photo.kind !== "photo") return errorJson("Only photos can go in the slideshow", 400);

  let name: string | null = null;
  try {
    const body = (await request.json()) as { name?: string };
    if (typeof body.name === "string" && body.name.trim()) name = body.name.trim().slice(0, 80);
  } catch {
    // A flag with no body is fine; the name is optional.
  }
  name = nameFor(session, name);

  await env.DB.prepare(
    `INSERT INTO slideshow_flags (photo_id, uploader_id, flagged_by, created_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (photo_id, uploader_id) DO UPDATE SET flagged_by = excluded.flagged_by`
  )
    .bind(id, session.uid, name, Date.now())
    .run();

  return json(await flagState(env.DB, id, session.uid));
};

// Take your own pick back. Nobody can remove someone else's.
export const onRequestDelete: PagesFunction<Env, "id"> = async ({ params, env, data }) => {
  const session = getSession(data);
  const id = routeParam(params.id);
  await env.DB.prepare(`DELETE FROM slideshow_flags WHERE photo_id = ? AND uploader_id = ?`)
    .bind(id, session.uid)
    .run();
  return json(await flagState(env.DB, id, session.uid));
};
