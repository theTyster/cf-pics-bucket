import type { Env } from "../_lib/env";
import { getSession } from "../_lib/session";
import { json, errorJson } from "../_lib/json";
import { MAX_PREVIEW_BYTES, PREVIEW_KEY } from "../_lib/preview";

const ADMIN_ONLY = "Only the album's admin can change the link preview.";

// Whether a preview photo is set. Any signed-in visitor may ask.
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return json({ set: (await env.PHOTOS.head(PREVIEW_KEY)) !== null });
};

// The admin's browser sends a small JPEG copy of the photo they chose.
export const onRequestPut: PagesFunction<Env> = async ({ request, env, data }) => {
  if (getSession(data).role !== "admin") return errorJson(ADMIN_ONLY, 403);

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0) return errorJson("Missing image", 400);
  if (bytes.byteLength > MAX_PREVIEW_BYTES) return errorJson("That preview image is too large.", 413);
  // JPEG files start FF D8 FF; nothing else is ever served from this address.
  const head = new Uint8Array(bytes.slice(0, 3));
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return errorJson("The preview must be a JPEG.", 400);

  await env.PHOTOS.put(PREVIEW_KEY, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  return json({ set: true });
};

export const onRequestDelete: PagesFunction<Env> = async ({ env, data }) => {
  if (getSession(data).role !== "admin") return errorJson(ADMIN_ONLY, 403);
  await env.PHOTOS.delete(PREVIEW_KEY);
  return json({ set: false });
};
