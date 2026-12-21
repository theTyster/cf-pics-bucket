import type { Env } from "../../../_lib/env";
import { errorJson } from "../../../_lib/json";
import { fullKey, isAllowedImageType, origKey, routeParam } from "../../../_lib/media";
import { hasValidTicket } from "../../../_lib/slideshow";

// A job's way to fetch a photo's original. It works only with a 'read' ticket,
// and only for the photos a job has business with: the ones somebody has put
// forward for the slideshow, and the ones still without a display copy, which
// the copy-making job has to open to make one.
export const onRequestGet: PagesFunction<Env, "id"> = async ({ params, request, env }) => {
  if (!(await hasValidTicket(request, env, "read"))) return errorJson("Not allowed", 403);
  const id = routeParam(params.id);

  const wanted = await env.DB.prepare(
    `SELECT 1 AS ok FROM photos p
      WHERE p.id = ? AND p.deleted_at IS NULL AND p.kind = 'photo'
        AND (p.view_bytes IS NULL OR EXISTS (SELECT 1 FROM slideshow_flags f WHERE f.photo_id = p.id))
      LIMIT 1`
  )
    .bind(id)
    .first();
  if (!wanted) return errorJson("Photo not found", 404);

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
