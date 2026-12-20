import type { Env } from "../../../_lib/env";
import { errorJson } from "../../../_lib/json";
import { fullKey, isAllowedImageType, origKey, routeParam } from "../../../_lib/media";
import { hasValidTicket } from "../../../_lib/slideshow";

// The rebuild job's way to fetch a photo. It works only with a 'read' ticket,
// and only for photos somebody has put forward for the slideshow.
export const onRequestGet: PagesFunction<Env, "id"> = async ({ params, request, env }) => {
  if (!(await hasValidTicket(request, env, "read"))) return errorJson("Not allowed", 403);
  const id = routeParam(params.id);

  const flagged = await env.DB.prepare(
    `SELECT 1 AS ok FROM slideshow_flags f JOIN photos p ON p.id = f.photo_id
      WHERE f.photo_id = ? AND p.deleted_at IS NULL AND p.kind = 'photo' LIMIT 1`
  )
    .bind(id)
    .first();
  if (!flagged) return errorJson("Photo not found", 404);

  const object = (await env.PHOTOS.get(origKey(id))) ?? (await env.PHOTOS.get(fullKey(id)));
  if (!object) return errorJson("Photo not found", 404);
  const stored = object.httpMetadata?.contentType;
  return new Response(object.body, {
    headers: {
      "content-type": isAllowedImageType(stored) ? (stored as string) : "image/jpeg",
      "content-length": String(object.size),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
};
