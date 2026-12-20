import type { Env } from "../../../_lib/env";
import type { SessionPayload } from "../../../_lib/session";
import { json, errorJson } from "../../../_lib/json";
import { MAX_SLIDE_BYTES, hasValidTicket, parseSlideNumber, slideKey } from "../../../_lib/slideshow";

// One slide as a picture. Signed-in people only, like the deck itself: the
// slides are made of the album's photos.
export const onRequestGet: PagesFunction<Env> = async ({ env, data, params }) => {
  if (!data.session) return errorJson("Not signed in", 401);
  const n = parseSlideNumber(params.n);
  if (n === null) return errorJson("No such slide", 404);
  const object = await env.PHOTOS.get(slideKey(n));
  if (!object) return errorJson("No such slide", 404);
  return new Response(object.body, {
    headers: {
      "content-type": "image/jpeg",
      "content-length": String(object.size),
      // The address carries a version, so a browser may keep what it has.
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
};

// Store one slide's picture. The same two callers as the deck: an admin from
// the album, and the rebuild job holding a 'publish' ticket.
export const onRequestPut: PagesFunction<Env> = async ({ request, env, data, params }) => {
  const session = data.session as SessionPayload | undefined;
  const allowed = session?.role === "admin" || (await hasValidTicket(request, env, "publish"));
  if (!allowed) return errorJson("You can't change the slideshow", 403);

  const n = parseSlideNumber(params.n);
  if (n === null) return errorJson("No such slide", 404);

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0) return errorJson("Missing picture", 400);
  if (bytes.byteLength > MAX_SLIDE_BYTES) return errorJson("That slide picture is too large", 413);
  const magic = new Uint8Array(bytes.slice(0, 3));
  if (magic[0] !== 0xff || magic[1] !== 0xd8 || magic[2] !== 0xff) {
    return errorJson("Slide pictures must be JPEG", 400);
  }

  await env.PHOTOS.put(slideKey(n), bytes, { httpMetadata: { contentType: "image/jpeg" } });
  return json({ ok: true });
};
