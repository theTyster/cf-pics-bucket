import type { Env } from "../../../_lib/env";
import type { SessionPayload } from "../../../_lib/session";
import { json, errorJson } from "../../../_lib/json";
import { clearSlides, hasValidTicket } from "../../../_lib/slideshow";

// Take every slide picture down, ahead of sending a fresh set.
export const onRequestDelete: PagesFunction<Env> = async ({ request, env, data }) => {
  const session = data.session as SessionPayload | undefined;
  const allowed = session?.role === "admin" || (await hasValidTicket(request, env, "publish"));
  if (!allowed) return errorJson("You can't change the slideshow", 403);
  await clearSlides(env);
  return json({ ok: true });
};
