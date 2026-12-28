import type { Env } from "../../../_lib/env";
import { getSession } from "../../../_lib/session";
import { errorJson, json } from "../../../_lib/json";
import { routeParam } from "../../../_lib/media";
import { aiOrigin } from "../../../_lib/ai/config";
import { connectionOwner, endConnections, personIdOf } from "../../../_lib/ai/connections";

// Disconnecting an app: your own, or anyone's for the admin. It stops working
// with the very next thing it asks for. Works with the feature switched off
// too, so tidying up never depends on it.
export const onRequestDelete: PagesFunction<Env, "id"> = async ({ params, request, env, data }) => {
  const session = getSession(data);
  const id = routeParam(params.id);
  const owner = await connectionOwner(env, id);
  if (!owner) return errorJson("That app is already disconnected.", 404);
  if (session.role !== "admin" && owner !== personIdOf(session)) {
    return errorJson("You can only disconnect your own apps", 403);
  }
  await endConnections(env, env.OAUTH_KV ? aiOrigin(request) : null, owner, id);
  return json({ ok: true });
};
