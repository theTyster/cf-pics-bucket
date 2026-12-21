import type { Env } from "../../../_lib/env";
import { json, errorJson } from "../../../_lib/json";
import { MAX_VIEW_BYTES, isJpeg, routeParam, viewKey } from "../../../_lib/media";
import { hasValidTicket } from "../../../_lib/slideshow";

// Store a display copy for a photo that has none.
//
// Photos added before display copies existed only have their original. The
// first browser to open one of those has the original in hand anyway, so it
// makes the small copy and sends it here, and everyone after that gets the
// small copy. Nothing else can make it: resizing a 12-megapixel photo does not
// fit in a Worker.
//
// Anyone signed in may do this, for any photo. The album is shared between
// people who trust each other with it, and what can be done here is narrow:
// only a photo with no copy yet takes one, the copy must be a JPEG of
// display-copy size, and the original (what zooming and downloading fetch) is
// never touched.
//
// The other caller is a job that works through every photo still without a
// copy in one go, holding a 'publish' ticket in place of a session.
//
// Deliberately not behind UPLOAD_DEADLINE. That date bounds what the album can
// grow to; this adds at most one small file per photo already in it.
export const onRequestPut: PagesFunction<Env, "id"> = async ({ params, request, env, data }) => {
  if (!data.session && !(await hasValidTicket(request, env, "publish"))) return errorJson("Not allowed", 403);
  const id = routeParam(params.id);

  const declaredBytes = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > MAX_VIEW_BYTES) {
    return errorJson("That copy is too large", 413);
  }

  const row = await env.DB.prepare(
    `SELECT kind, view_bytes FROM photos WHERE id = ? AND deleted_at IS NULL AND status = 'ready'`
  )
    .bind(id)
    .first<{ kind: string; view_bytes: number | null }>();
  if (!row || row.kind !== "photo") return errorJson("Photo not found", 404);
  // Someone else got here first. Their copy stands.
  if (row.view_bytes !== null) return json({ ok: true, stored: false });

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0) return errorJson("Missing picture", 400);
  if (bytes.byteLength > MAX_VIEW_BYTES) return errorJson("That copy is too large", 413);
  if (!isJpeg(bytes)) return errorJson("The copy must be a JPEG", 400);

  await env.PHOTOS.put(viewKey(id), bytes, { httpMetadata: { contentType: "image/jpeg" } });
  // The row is marked only once the file is there, so the album never points a
  // viewer at a copy that does not exist. If the photo was removed while this
  // ran, its files went with it and this copy has to follow.
  const marked = await env.DB.prepare(
    `UPDATE photos SET view_bytes = ? WHERE id = ? AND deleted_at IS NULL AND view_bytes IS NULL`
  )
    .bind(bytes.byteLength, id)
    .run();
  if (marked.meta.changes === 0) {
    const still = await env.DB.prepare(`SELECT view_bytes FROM photos WHERE id = ? AND deleted_at IS NULL`)
      .bind(id)
      .first<{ view_bytes: number | null }>();
    if (!still) await env.PHOTOS.delete(viewKey(id)).catch(() => {});
  }

  return json({ ok: true, stored: marked.meta.changes > 0 });
};
