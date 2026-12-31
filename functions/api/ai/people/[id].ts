import type { Env } from "../../../_lib/env";
import { getSession } from "../../../_lib/session";
import { errorJson, json } from "../../../_lib/json";
import { routeParam } from "../../../_lib/media";
import { aiOrigin } from "../../../_lib/ai/config";
import { endConnections } from "../../../_lib/ai/connections";

// The admin's switch for one person. Off ends every app they have connected
// and keeps new ones out until it is on again.
export const onRequestPut: PagesFunction<Env, "id"> = async ({ params, request, env, data }) => {
  if (getSession(data).role !== "admin") return errorJson("Only the album's admin can change this.", 403);
  let body: { allowed?: boolean };
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid request", 400);
  }
  if (typeof body.allowed !== "boolean") return errorJson("Invalid request", 400);

  const id = routeParam(params.id);
  const changed = await env.DB.prepare(`UPDATE people SET ai_off = ? WHERE id = ?`)
    .bind(body.allowed ? 0 : 1, id)
    .run();
  if (changed.meta.changes === 0) return errorJson("That name isn't on the list any more.", 404);
  if (!body.allowed) await endConnections(env, env.OAUTH_KV ? aiOrigin(request) : null, id, null);
  return json({ ok: true, allowed: body.allowed });
};
