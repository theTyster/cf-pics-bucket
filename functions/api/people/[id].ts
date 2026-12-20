import type { Env } from "../../_lib/env";
import { getSession } from "../../_lib/session";
import { json, errorJson } from "../../_lib/json";

// Taking a name off the list. Admin only. What that person added stays in the
// album under their name; they just can no longer be picked.
export const onRequestDelete: PagesFunction<Env, "id"> = async ({ params, env, data }) => {
  if (getSession(data).role !== "admin") return errorJson("Only the album's admin can change the names.", 403);
  await env.DB.prepare(`DELETE FROM people WHERE id = ?`).bind(params.id).run();
  return json({ ok: true });
};
