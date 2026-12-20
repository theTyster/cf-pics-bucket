import type { Env } from "../../_lib/env";
import { getSession, ownsItem } from "../../_lib/session";
import { json, errorJson } from "../../_lib/json";

interface OwnerRow {
  uploader_id: string;
  author_name: string;
}

async function findComment(db: D1Database, id: string): Promise<OwnerRow | null> {
  return db
    .prepare(`SELECT uploader_id, author_name FROM comments WHERE id = ? AND deleted_at IS NULL`)
    .bind(id)
    .first<OwnerRow>();
}

export const onRequestDelete: PagesFunction<Env, "id"> = async ({ params, env, data }) => {
  const session = getSession(data);

  const row = await findComment(env.DB, params.id as string);
  if (!row) return errorJson("Comment not found", 404);
  if (!ownsItem(session, row.uploader_id, row.author_name)) {
    return errorJson("You can only remove your own comments", 403);
  }

  await env.DB.prepare(`UPDATE comments SET deleted_at = ? WHERE id = ?`).bind(Date.now(), params.id).run();
  return json({ ok: true });
};

// Rewording a comment. Same rule as removing one: yours, or you are the admin.
export const onRequestPatch: PagesFunction<Env, "id"> = async ({ params, request, env, data }) => {
  const session = getSession(data);

  let body: { body?: string };
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid request", 400);
  }
  const text = typeof body.body === "string" ? body.body.trim().slice(0, 2000) : "";
  if (!text) return errorJson("A comment can't be empty. Remove it instead.", 400);

  const row = await findComment(env.DB, params.id as string);
  if (!row) return errorJson("Comment not found", 404);
  if (!ownsItem(session, row.uploader_id, row.author_name)) {
    return errorJson("You can only edit your own comments", 403);
  }

  await env.DB.prepare(`UPDATE comments SET body = ? WHERE id = ?`).bind(text, params.id).run();
  return json({ body: text });
};
