import type { Env } from "../_lib/env";
import { errorJson } from "../_lib/json";
import { authServer, executionContext } from "../_lib/ai/auth";
import { aiAccess, aiOrigin } from "../_lib/ai/config";

// Where an AI app introduces itself and trades a person's yes for a token. All
// of it is the library's.
export const onRequest: PagesFunction<Env> = async (context) => {
  const origin = aiOrigin(context.request);
  if (!origin || aiAccess(context.env) === "off") return errorJson("Not found", 404);
  return authServer(origin).fetch(context.request, context.env, executionContext(context));
};
