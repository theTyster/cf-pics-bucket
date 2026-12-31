import type { Env } from "../_lib/env";
import { errorJson } from "../_lib/json";
import { authServer, executionContext } from "../_lib/ai/auth";
import { aiAccess, aiOrigin } from "../_lib/ai/config";
import { albumServer } from "../_lib/ai/resource";

// How an AI app finds out where to sign in. Says nothing about the album.
export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const origin = aiOrigin(request);
  if (!origin || aiAccess(env) === "off") return errorJson("Not found", 404);
  const { pathname } = new URL(request.url);
  const ctx = executionContext(context);
  return pathname.startsWith("/.well-known/oauth-protected-resource")
    ? albumServer(origin, env).fetch(request, env, ctx)
    : authServer(origin).fetch(request, env, ctx);
};
