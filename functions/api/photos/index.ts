import type { Env } from "../../_lib/env";
import { getSession, nameFor } from "../../_lib/session";
import { json, errorJson } from "../../_lib/json";
import {
  MAX_VIEW_BYTES,
  deleteMedia,
  isAllowedImageType,
  isJpeg,
  origKey,
  thumbKey,
  viewKey,
  toMediaDTO,
  uploadsClosedReason,
  type MediaRow,
} from "../../_lib/media";
import { signDownloadToken } from "../../_lib/session";
import { uploadedBy } from "../../_lib/uploaders";
import { backfillTakenAt } from "../../_lib/takenBackfill";
import { EXIF_HEAD_BYTES, plausibleTakenAt, readTakenAt } from "../../../shared/takenAt";

const MAX_LIMIT = 60;
const DEFAULT_LIMIT = 30;
// Photos are stored at their original size now, so this has to clear a full
// camera JPEG rather than a 2048px render — a 48MP phone shot is ~15 MB, a
// high-megapixel DSLR JPEG rarely past 25. Kept well under Cloudflare's 100 MB
// request cap because `formData()` buffers the body in the worker's memory.
const MAX_ORIGINAL_BYTES = 32 * 1024 * 1024;
const MAX_THUMB_BYTES = 1 * 1024 * 1024;
// Reject oversized bodies from the header, before `formData()` buffers the
// whole thing into the worker's 128 MB of memory. Generous slack over
// original + thumb + display copy for multipart framing and the other fields.
const MAX_BODY_BYTES = MAX_ORIGINAL_BYTES + MAX_THUMB_BYTES + MAX_VIEW_BYTES + 1024 * 1024;

export const onRequestGet: PagesFunction<Env> = async ({ request, env, data, waitUntil }) => {
  const session = getSession(data);
  const url = new URL(request.url);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(url.searchParams.get("limit")) || DEFAULT_LIMIT));
  const cursorParam = url.searchParams.get("cursor");
  const by = url.searchParams.get("by");

  // `status` keeps videos out of the feed until their bytes have actually
  // landed in R2 — a row is created when a multipart upload starts, which can be
  // minutes before it finishes.
  let where = "deleted_at IS NULL AND status = 'ready'";
  const params: (string | number)[] = [session.uid];
  if (cursorParam) {
    const [takenAtStr, id] = cursorParam.split(":");
    const takenAt = Number(takenAtStr);
    if (!Number.isFinite(takenAt) || !id) return errorJson("Invalid cursor", 400);
    where += " AND (taken_at < ? OR (taken_at = ? AND id < ?))";
    params.push(takenAt, takenAt, id);
  } else {
    // Opening the album is also what works through photos stored before it
    // sorted by capture time. After the response, never in its way.
    waitUntil(backfillTakenAt(env));
  }
  // Filtered here and not in the browser, which only ever holds the pages it has
  // loaded so far: someone's photos may all be further down than that.
  if (by !== null) {
    const uploader = uploadedBy(by);
    where += ` AND ${uploader.where}`;
    params.push(...uploader.params);
  }
  params.push(limit);

  const { results } = await env.DB.prepare(
    `SELECT id, bytes, width, height, uploader_id, uploader_name, created_at, taken_at, kind, mime_type, duration_ms,
            view_bytes,
            (SELECT COUNT(*) FROM slideshow_flags f WHERE f.photo_id = photos.id) AS flag_count,
            (SELECT COUNT(*) FROM slideshow_flags f WHERE f.photo_id = photos.id AND f.uploader_id = ?) AS flagged_by_me
       FROM photos
      WHERE ${where}
      ORDER BY taken_at DESC, id DESC
      LIMIT ?`
  )
    .bind(...params)
    .all<MediaRow>();

  const photos = await Promise.all(results.map((row) => toMediaDTO(row, session, env.SESSION_SECRET)));

  const last = results[results.length - 1];
  const nextCursor = results.length === limit && last ? `${last.taken_at ?? last.created_at}:${last.id}` : null;

  return json({ photos, nextCursor });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env, data }) => {
  const session = getSession(data);

  const closed = uploadsClosedReason(env.UPLOAD_DEADLINE);
  if (closed) return errorJson(closed, 403);

  const declaredBytes = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
    return errorJson("Photo is too large", 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return errorJson("Invalid upload", 400);
  }

  const original = form.get("original");
  const thumb = form.get("thumb");
  const viewRaw = form.get("view");
  const widthRaw = form.get("width");
  const heightRaw = form.get("height");
  const uploaderNameRaw = form.get("uploaderName");
  const takenAtRaw = form.get("takenAt");
  const takenSourceRaw = form.get("takenSource");

  if (!(original instanceof File) || !(thumb instanceof File)) {
    return errorJson("Missing photo data", 400);
  }
  // An exact allowlist rather than an `image/` prefix: these bytes are served
  // back from the album's own origin, so the set of formats that can be stored
  // has to be the same set the file endpoint is willing to name on the way out.
  if (!isAllowedImageType(original.type) || !thumb.type.startsWith("image/")) {
    return errorJson("That photo format isn't supported.", 400);
  }
  if (original.size > MAX_ORIGINAL_BYTES) return errorJson("Photo is too large", 413);
  if (thumb.size > MAX_THUMB_BYTES) return errorJson("Photo is too large", 400);

  const width = Math.round(Number(widthRaw));
  const height = Math.round(Number(heightRaw));
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return errorJson("Missing photo dimensions", 400);
  }

  const uploaderName = nameFor(
    session,
    typeof uploaderNameRaw === "string" && uploaderNameRaw.trim() ? uploaderNameRaw.trim().slice(0, 80) : null
  );

  // The display copy is an extra. One that is missing or not what it should be
  // is left out, never a reason to turn the photo away: the viewer shows the
  // original instead and makes a copy later.
  const view =
    viewRaw instanceof File &&
    viewRaw.size > 0 &&
    viewRaw.size <= MAX_VIEW_BYTES &&
    isJpeg(await viewRaw.slice(0, 3).arrayBuffer())
      ? viewRaw
      : null;

  const id = crypto.randomUUID();

  try {
    await Promise.all([
      // The File goes to R2 as-is rather than through `arrayBuffer()`: it keeps
      // a second full-size copy of a 32 MB photo out of the worker's memory,
      // and it is the guest's exact bytes that get stored either way.
      env.PHOTOS.put(origKey(id), original, { httpMetadata: { contentType: original.type } }),
      env.PHOTOS.put(thumbKey(id), thumb, { httpMetadata: { contentType: "image/jpeg" } }),
      view ? env.PHOTOS.put(viewKey(id), view, { httpMetadata: { contentType: "image/jpeg" } }) : null,
    ]);
  } catch {
    await deleteMedia(env.PHOTOS, id).catch(() => {});
    return errorJson("Upload failed, please try again", 502);
  }

  const createdAt = Date.now();
  const bytes = original.size + thumb.size;

  // When it was taken. The file itself is the best witness; a photo that had to
  // be converted in the browser has lost its EXIF by now, so what the browser
  // read before converting comes next, then the file's own date, then now.
  const fromFile = await readTakenAt(await original.slice(0, EXIF_HEAD_BYTES).arrayBuffer(), createdAt);
  const fromBrowser = typeof takenAtRaw === "string" ? plausibleTakenAt(Number(takenAtRaw), createdAt) : null;
  const takenAt = fromFile ?? fromBrowser ?? createdAt;
  const takenSource =
    fromFile !== null ? "exif" : fromBrowser !== null ? (takenSourceRaw === "exif" ? "exif" : "file") : "upload";
  try {
    await env.DB.prepare(
      `INSERT INTO photos (id, bytes, width, height, uploader_id, uploader_name, created_at, mime_type,
                           taken_at, taken_source, view_bytes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        bytes,
        width,
        height,
        session.uid,
        uploaderName,
        createdAt,
        original.type,
        takenAt,
        takenSource,
        view ? view.size : null
      )
      .run();
  } catch {
    await deleteMedia(env.PHOTOS, id).catch(() => {});
    return errorJson("Upload failed, please try again", 502);
  }

  return json({
    photo: {
      id,
      kind: "photo",
      bytes,
      width,
      height,
      durationMs: null,
      mimeType: original.type,
      uploaderName,
      createdAt,
      takenAt,
      canDelete: true,
      downloadToken: await signDownloadToken(id, env.SESSION_SECRET),
      flagCount: 0,
      flagged: false,
      hasView: view !== null,
    },
  });
};
