import type { Env } from "./_lib/env";
import { errorJson } from "./_lib/json";
import { executionContext } from "./_lib/ai/auth";
import { aiAccess, aiOrigin } from "./_lib/ai/config";
import { albumServer } from "./_lib/ai/resource";

// The one address an AI app talks to. Without a valid sign-in the answer is
// where to get one, and nothing about the album.
export const onRequest: PagesFunction<Env> = async (context) => {
  const origin = aiOrigin(context.request);
  if (!origin || aiAccess(context.env) === "off") return errorJson("Not found", 404);
  return albumServer(origin, context.env).fetch(context.request, context.env, executionContext(context));
};
