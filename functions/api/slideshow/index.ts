import type { Env } from "../../_lib/env";
import { getSession, signDownloadToken } from "../../_lib/session";
import { json } from "../../_lib/json";
import { SLIDESHOW_DOWNLOAD_ID, SLIDESHOW_KEY, listSlides } from "../../_lib/slideshow";

// What the album needs to draw the slideshow strip: is there a file yet, how
// fresh is it, and may this person replace it.
export const onRequestGet: PagesFunction<Env> = async ({ env, data }) => {
  const session = getSession(data);
  const head = await env.PHOTOS.head(SLIDESHOW_KEY);
  const picks = await env.DB.prepare(
    `SELECT COUNT(DISTINCT f.photo_id) AS total
       FROM slideshow_flags f JOIN photos p ON p.id = f.photo_id
      WHERE p.deleted_at IS NULL`
  ).first<{ total: number }>();
  const slides = await listSlides(env);
  return json({
    available: head !== null,
    updatedAt: head ? head.uploaded.getTime() : null,
    bytes: head ? head.size : null,
    pickCount: picks?.total ?? 0,
    canReplace: session.role === "admin",
    slides: slides.numbers,
    slidesVersion: slides.version,
    // Goes on the download link, since a phone's download leaves the cookie behind.
    downloadToken: head ? await signDownloadToken(SLIDESHOW_DOWNLOAD_ID, env.SESSION_SECRET) : null,
  });
};
