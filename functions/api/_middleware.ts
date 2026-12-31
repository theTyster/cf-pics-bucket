import type { Env } from "../_lib/env";
import { parseCookie, verifySession, verifyDownloadToken, SESSION_COOKIE } from "../_lib/session";
import { errorJson } from "../_lib/json";
import { SLIDESHOW_DOWNLOAD_ID, TICKET_HEADER, isConfigured } from "../_lib/slideshow";

// Signing in and signing out must work without a valid session: /api/login is
// how you get one, and /api/logout has to be able to clear a cookie whose
// session has already expired (otherwise the stale cookie is stuck).
const PUBLIC_PATHS = new Set(["/api/login", "/api/logout"]);

// A download request carries its own signed token as a fallback credential —
// see signDownloadToken's comment for why the cookie alone isn't reliable
// here. Scoped tightly: only this one path, only the download variant, and
// only with a token that verifies for the exact id in the URL. Every other
// request (thumb/full/video, embedded in <img>/<video> and reliably running
// inside the page's own cookie jar) still needs the session cookie below.
const DOWNLOAD_FILE_PATH = /^\/api\/photos\/([^/]+)\/file$/;

async function hasValidDownloadToken(url: URL, env: Env): Promise<boolean> {
  const match = DOWNLOAD_FILE_PATH.exec(url.pathname);
  if (!match) return false;
  const isDownload = url.searchParams.get("v") === "download" || url.searchParams.get("download") === "1";
  if (!isDownload) return false;
  const token = url.searchParams.get("token");
  if (!token) return false;
  return verifyDownloadToken(token, match[1], env.SESSION_SECRET);
}

// The slideshow file is downloaded the same way a photo is, and a phone drops
// the cookie from that request the same way. Without this the "download" was
// the 25 bytes of the "Not signed in" answer, saved under the deck's name.
const SLIDESHOW_FILE_PATH = "/api/slideshow/file";

function isSlideshowDownload(request: Request, url: URL): boolean {
  return request.method === "GET" && url.pathname.replace(/\/+$/, "") === SLIDESHOW_FILE_PATH;
}

async function hasValidSlideshowToken(request: Request, url: URL, env: Env): Promise<boolean> {
  if (!isSlideshowDownload(request, url)) return false;
  const token = url.searchParams.get("token");
  if (!token) return false;
  return verifyDownloadToken(token, SLIDESHOW_DOWNLOAD_ID, env.SESSION_SECRET);
}

// The slideshow rebuild job has no session. It carries a short-lived ticket in
// a header instead, and only these routes will look at one; each of them checks
// the ticket against the database itself before doing anything.
function isTicketRoute(request: Request, url: URL): boolean {
  if (!request.headers.get(TICKET_HEADER)) return false;
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "/api/slideshow/file") return request.method === "PUT";
  if (path === "/api/slideshow/slides") return request.method === "DELETE";
  if (/^\/api\/slideshow\/slides\/\d{1,3}$/.test(path)) return request.method === "PUT";
  // The job that makes display copies for photos stored without one.
  if (/^\/api\/photos\/[^/]+\/view$/.test(path)) return request.method === "PUT";
  return path.startsWith("/api/machine/") && request.method === "GET";
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  // Nothing opens until the passwords and the signing secret have been set.
  if (!isConfigured(context.env)) return errorJson("This album isn't set up yet.", 503);
  if (PUBLIC_PATHS.has(url.pathname.replace(/\/+$/, ""))) return context.next();
  if (isTicketRoute(context.request, url)) return context.next();
  if (await hasValidDownloadToken(url, context.env)) return context.next();
  if (await hasValidSlideshowToken(context.request, url, context.env)) {
    context.data.slideshowDownload = true;
    return context.next();
  }

  const token = parseCookie(context.request.headers.get("Cookie"), SESSION_COOKIE);
  const session = token ? await verifySession(token, context.env.SESSION_SECRET) : null;
  if (!session) {
    // A browser that came for the slideshow file goes back to the album, where
    // it can sign in, rather than being handed an error to save as the file.
    if (isSlideshowDownload(context.request, url) && (context.request.headers.get("accept") ?? "").includes("text/html")) {
      return Response.redirect(new URL("/", url).toString(), 303);
    }
    return errorJson("Not signed in", 401);
  }

  context.data.session = session;
  return context.next();
};
