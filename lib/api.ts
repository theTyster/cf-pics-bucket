import { ApiError } from "./apiError";
import { withRetry, xhrSend } from "./xhr";

export { ApiError };

export interface PhotoDTO {
  id: string;
  kind: "photo" | "video";
  // Stored size, item plus thumbnail — see MediaDTO in functions/_lib/media.ts.
  // Read by the multi-select save to weigh a selection before fetching it.
  bytes: number;
  width: number;
  height: number;
  durationMs: number | null;
  mimeType: string | null;
  uploaderName: string | null;
  createdAt: number;
  // When it was taken; the album is ordered by this, newest first.
  takenAt: number;
  canDelete: boolean;
  downloadToken: string;
  // Slideshow picks: how many people put this forward, and whether I did.
  flagCount: number;
  flagged: boolean;
  // Whether the photo has a display copy; see `stageUrl` in lib/media.ts.
  hasView: boolean;
}

export interface SlideshowInfo {
  available: boolean;
  updatedAt: number | null;
  bytes: number | null;
  pickCount: number;
  canReplace: boolean;
  // Pictures of the deck's slides, by slide number; slide 1 is the title.
  slides: number[];
  slidesVersion: number;
  // Signs the download link; null while there is no file.
  downloadToken: string | null;
}

export interface UploadedPart {
  partNumber: number;
  etag: string;
}

export interface CommentDTO {
  id: string;
  authorName: string;
  body: string;
  createdAt: number;
  canDelete: boolean;
}

// A request with no upload in it should answer quickly. Without a limit, a
// connection that silently dies leaves the caller waiting for ever.
const CALL_TIMEOUT_MS = 60_000;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, signal: init?.signal ?? AbortSignal.timeout(CALL_TIMEOUT_MS) });
  } catch {
    throw new ApiError("The connection dropped. Please try again.", 502);
  }
  if (!res.ok) {
    let message = "Something went wrong. Please try again.";
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore, use default message
    }
    throw new ApiError(message, res.status);
  }
  return res.json() as Promise<T>;
}

export function login(password: string) {
  return call<{ role: "guest" | "admin" }>("/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
}

export interface Person {
  id: string;
  name: string;
}

// Who this visitor is and the names they can pick from.
export interface SessionInfo {
  role: "guest" | "admin";
  name: string | null;
  named: boolean;
  people: Person[];
  // Whether AI apps can be connected to this album at all.
  ai: boolean;
}

export function getSessionInfo() {
  return call<SessionInfo>("/api/session");
}

// "I am this person", or null for "I am a guest".
export function choosePerson(personId: string | null) {
  return call<SessionInfo>("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ personId }),
  });
}

export function addPerson(name: string) {
  return call<{ person: Person }>("/api/people", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export function removePerson(id: string) {
  return call<{ ok: true }>(`/api/people/${id}`, { method: "DELETE" });
}

// An AI app someone connected to the album.
export interface AiConnection {
  id: string;
  personName: string;
  appName: string;
  appHost: string;
  canAdd: boolean;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface AiInfo {
  access: "off" | "look" | "add";
  name: string | null;
  isAdmin: boolean;
  // Your own, or everyone's for the admin.
  connections: AiConnection[];
  // For the admin only: who may connect an app.
  people: { id: string; name: string; allowed: boolean }[];
}

export function getAiInfo() {
  return call<AiInfo>("/api/ai/connections");
}

export function disconnectAi(id: string) {
  return call<{ ok: true }>(`/api/ai/connections/${id}`, { method: "DELETE" });
}

export function setAiAllowed(personId: string, allowed: boolean) {
  return call<{ ok: true; allowed: boolean }>(`/api/ai/people/${personId}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ allowed }),
  });
}

// The link preview photo: whether one is set, setting it, taking it down.
export function getPreview() {
  return call<{ set: boolean }>("/api/preview");
}

export function setPreview(image: Blob) {
  return call<{ set: boolean }>("/api/preview", {
    method: "PUT",
    headers: { "content-type": "image/jpeg" },
    body: image,
  });
}

export function removePreview() {
  return call<{ set: boolean }>("/api/preview", { method: "DELETE" });
}

export function logout() {
  return call<{ ok: true }>("/api/logout", { method: "POST" });
}

// Whose photos to show: a name, NO_NAME for what was added without one, or null
// for everyone's.
export type UploaderFilter = string | null;
export const NO_NAME = "";

export function listPhotos(options: { by: UploaderFilter; cursor?: string }) {
  const query = new URLSearchParams();
  if (options.by !== null) query.set("by", options.by);
  if (options.cursor) query.set("cursor", options.cursor);
  const qs = query.toString();
  return call<{ photos: PhotoDTO[]; nextCursor: string | null }>(`/api/photos${qs ? `?${qs}` : ""}`);
}

// Someone with something in the album; the name is null for items without one.
export interface Uploader {
  name: string | null;
  items: number;
}

export function listUploaders() {
  return call<{ uploaders: Uploader[] }>("/api/uploaders");
}

export function uploadPhoto(
  image: { original: Blob; thumb: Blob; view: Blob | null; width: number; height: number },
  uploaderName: string,
  taken: { takenAt: number; takenSource: "exif" | "file" } | null
) {
  return withRetry(3, () => {
    const form = new FormData();
    // The part's own Content-Type carries the real format through to the server,
    // which is what decides how the file is stored and served back.
    form.append("original", image.original, "original");
    form.append("thumb", image.thumb, "thumb.jpg");
    if (image.view) form.append("view", image.view, "view.jpg");
    form.append("width", String(image.width));
    form.append("height", String(image.height));
    if (uploaderName) form.append("uploaderName", uploaderName);
    if (taken) {
      form.append("takenAt", String(taken.takenAt));
      form.append("takenSource", taken.takenSource);
    }
    return xhrSend<{ photo: PhotoDTO }>({ method: "POST", url: "/api/photos", body: form });
  });
}

export function deletePhoto(id: string) {
  return call<{ ok: true }>(`/api/photos/${id}`, { method: "DELETE" });
}

// Hands the album a display copy for a photo that was stored without one.
export function putView(photoId: string, jpeg: Blob) {
  return call<{ ok: true; stored: boolean }>(`/api/photos/${photoId}/view`, {
    method: "PUT",
    headers: { "content-type": "image/jpeg" },
    body: jpeg,
    signal: AbortSignal.timeout(2 * 60_000),
  });
}

export function setFlag(photoId: string, flagged: boolean, name: string) {
  return call<{ flagged: boolean; flagCount: number }>(`/api/photos/${photoId}/flag`, {
    method: flagged ? "PUT" : "DELETE",
    headers: { "content-type": "application/json" },
    body: flagged ? JSON.stringify({ name }) : undefined,
  });
}

export function getSlideshow() {
  return call<SlideshowInfo>("/api/slideshow");
}

export const SLIDESHOW_FILE_URL = "/api/slideshow/file";

export function slideshowDownloadUrl(token: string): string {
  return `${SLIDESHOW_FILE_URL}?token=${encodeURIComponent(token)}`;
}

export function replaceSlideshow(file: File) {
  return call<{ ok: true }>(SLIDESHOW_FILE_URL, {
    method: "PUT",
    body: file,
    signal: AbortSignal.timeout(10 * 60_000),
  });
}

export function slideUrl(n: number, version: number): string {
  return `/api/slideshow/slides/${n}?v=${version}`;
}

export function putSlide(n: number, jpeg: Blob) {
  return call<{ ok: true }>(`/api/slideshow/slides/${n}`, {
    method: "PUT",
    headers: { "content-type": "image/jpeg" },
    body: jpeg,
    signal: AbortSignal.timeout(2 * 60_000),
  });
}

export function clearSlides() {
  return call<{ ok: true }>("/api/slideshow/slides", { method: "DELETE" });
}

export function listComments(photoId: string) {
  return call<{ comments: CommentDTO[] }>(`/api/photos/${photoId}/comments`);
}

export function addComment(photoId: string, authorName: string, body: string) {
  return call<{ comment: CommentDTO }>(`/api/photos/${photoId}/comments`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ authorName, body }),
  });
}

export function editComment(id: string, body: string) {
  return call<{ body: string }>(`/api/comments/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body }),
  });
}

export function deleteComment(id: string) {
  return call<{ ok: true }>(`/api/comments/${id}`, { method: "DELETE" });
}

export function createVideoUpload(input: {
  bytes: number;
  width: number;
  height: number;
  durationMs: number | null;
  mimeType: string;
  uploaderName: string;
  takenAt?: number;
}) {
  return call<{ id: string; uploadId: string; partSize: number }>("/api/videos", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function completeVideoUpload(id: string, uploadId: string, parts: UploadedPart[], thumb: Blob) {
  const form = new FormData();
  form.append("uploadId", uploadId);
  form.append("parts", JSON.stringify(parts));
  form.append("thumb", thumb, "thumb.jpg");
  return call<{ photo: PhotoDTO }>(`/api/videos/${id}/complete`, {
    method: "POST",
    body: form,
    // Stitching a large video together can take R2 a while.
    signal: AbortSignal.timeout(5 * 60_000),
  });
}

export function cancelVideoUpload(id: string, uploadId: string) {
  return call<{ ok: true }>(`/api/videos/${id}?uploadId=${encodeURIComponent(uploadId)}`, {
    method: "DELETE",
  });
}

// `thumb` is the grid tile, `view` the display copy the viewer shows, `full`
// the original. Each is a different address, so the browser keeps them apart.
export function photoUrl(id: string, variant: "thumb" | "view" | "full" | "video"): string {
  return `/api/photos/${id}/file?v=${variant}`;
}

// The one download path in the app. Every guest, on every platform, gets these
// bytes — the server picks the best variant it holds and sets the filename, so
// nothing is left to whatever the browser's long-press menu decides to do.
//
// The token rides along in the URL rather than relying on the session cookie:
// some browsers' download managers (notably iOS Safari, once Range is
// involved) hand large or resumed downloads off to a process that does not
// reliably carry cookies. See signDownloadToken's comment in
// functions/_lib/session.ts for the full story.
export function downloadUrl(id: string, token: string): string {
  return `/api/photos/${id}/file?v=download&token=${encodeURIComponent(token)}`;
}
