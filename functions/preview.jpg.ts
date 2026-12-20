import type { Env } from "./_lib/env";
import { PREVIEW_KEY } from "./_lib/preview";

// Public on purpose: the apps that draw a link preview fetch it with no
// password. Everything else about the album stays behind the sign-in.
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const object = await env.PHOTOS.get(PREVIEW_KEY);
  if (!object) return new Response("No preview photo has been chosen.", { status: 404 });
  return new Response(object.body, {
    headers: {
      "content-type": "image/jpeg",
      // Short, so a newly chosen photo (or a removed one) takes over quickly.
      "cache-control": "public, max-age=300",
    },
  });
};
