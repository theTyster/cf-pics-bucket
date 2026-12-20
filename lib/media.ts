import { site } from "@/site.config";
import { photoUrl, type PhotoDTO } from "./api";

export function mediaAlt(photo: PhotoDTO): string {
  const noun = photo.kind === "video" ? "Video" : "Photo";
  return photo.uploaderName ? `${noun} from ${photo.uploaderName}` : `${site.mediaLabel} ${noun.toLowerCase()}`;
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// The display copy: what the viewer shows in place of the original. A phone
// photo is several megabytes; this is a few hundred kilobytes and still has
// more pixels than the viewer's stage has on any screen.
export const VIEW_MAX_EDGE = 1600;
// An original already this light is its own display copy.
const VIEW_WORTH_BYTES = 1024 * 1024;

/** Whether a photo of this type and size gets a display copy at all. */
export function worthDisplayCopy(mimeType: string | null, bytes: number): boolean {
  // A GIF may move, and a copy would be one still frame of it.
  return mimeType !== "image/gif" && bytes > VIEW_WORTH_BYTES;
}

// What the viewer shows for a photo: its display copy when it has one, else
// the original itself, at the address a browser that has opened the photo
// before already holds it under.
export function stageUrl(photo: PhotoDTO): string {
  return photoUrl(photo.id, photo.hasView ? "view" : "full");
}

/** How many pixels wide a photo's display copy is. */
export function displayCopyWidth(photo: PhotoDTO): number {
  return Math.round(photo.width * Math.min(1, VIEW_MAX_EDGE / Math.max(photo.width, photo.height)));
}
