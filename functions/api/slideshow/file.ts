import type { Env } from "../../_lib/env";
import type { SessionPayload } from "../../_lib/session";
import { json, errorJson } from "../../_lib/json";
import {
  MAX_SLIDESHOW_BYTES,
  SLIDESHOW_CONTENT_TYPE,
  slideshowFilename,
  SLIDESHOW_KEY,
  hasValidTicket,
  clearSlides,
} from "../../_lib/slideshow";

// Download the slideshow. Signed-in people only: the deck is full of the same
// photos the album is. A download token counts as signed in here, because only
// a signed-in album is ever given one (see the gate in ../_middleware.ts).
export const onRequestGet: PagesFunction<Env> = async ({ env, data }) => {
  if (!data.session && data.slideshowDownload !== true) return errorJson("Not signed in", 401);
  const object = await env.PHOTOS.get(SLIDESHOW_KEY);
  if (!object) return errorJson("The slideshow isn't here yet", 404);
  return new Response(object.body, {
    headers: {
      "content-type": SLIDESHOW_CONTENT_TYPE,
      "content-length": String(object.size),
      "content-disposition": `attachment; filename="${slideshowFilename(env)}"`,
      "cache-control": "private, no-cache",
      "x-content-type-options": "nosniff",
      etag: object.httpEtag,
    },
  });
};

// Replace the slideshow. Two callers may: an admin from the album, and the
// rebuild job holding a 'publish' ticket.
export const onRequestPut: PagesFunction<Env> = async ({ request, env, data }) => {
  const session = data.session as SessionPayload | undefined;
  const allowed = session?.role === "admin" || (await hasValidTicket(request, env, "publish"));
  if (!allowed) return errorJson("You can't replace the slideshow", 403);

  const declared = Number(request.headers.get("content-length"));
  if (!Number.isFinite(declared) || declared <= 0) return errorJson("Missing file", 400);
  if (declared > MAX_SLIDESHOW_BYTES) return errorJson("Slideshow is too large", 413);

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0) return errorJson("Missing file", 400);
  if (bytes.byteLength > MAX_SLIDESHOW_BYTES) return errorJson("Slideshow is too large", 413);
  // A .pptx is a zip archive; refuse anything that plainly isn't one.
  const magic = new Uint8Array(bytes.slice(0, 2));
  if (magic[0] !== 0x50 || magic[1] !== 0x4b) return errorJson("That isn't a PowerPoint file", 400);

  await env.PHOTOS.put(SLIDESHOW_KEY, bytes, { httpMetadata: { contentType: SLIDESHOW_CONTENT_TYPE } });
  // The old deck's slide pictures no longer match; whoever sent this deck
  // sends its pictures next.
  await clearSlides(env);
  return json({ ok: true, bytes: bytes.byteLength });
};
