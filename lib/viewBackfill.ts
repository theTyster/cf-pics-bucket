import { photoUrl, putView, type PhotoDTO } from "./api";
import { makeViewImage } from "./imageProcessing";
import { worthDisplayCopy } from "./media";

// Photos added before display copies existed only have their original, so the
// viewer has to show that. Whoever opens one has just downloaded the original
// anyway; this turns it into the small copy and hands that to the album, so the
// next person, and this one's next visit, gets the small copy instead.
//
// Called when an original has finished loading in the viewer.

// Opening a photo for this means holding every pixel of it in memory at once.
// Past this size that is too much to ask of someone's phone for a favour, and
// the photo simply goes on being shown as it is.
const MAX_PIXELS = 40_000_000;

// Asked once per photo per visit, whether it worked or not.
const offered = new Set<string>();
// One at a time: two photos open in memory together is how a phone's browser
// tab gets closed underneath it.
let line: Promise<void> = Promise.resolve();

export function offerDisplayCopy(photo: PhotoDTO): void {
  if (photo.kind !== "photo" || photo.hasView || offered.has(photo.id)) return;
  if (!worthDisplayCopy(photo.mimeType, photo.bytes)) return;
  if (photo.width * photo.height > MAX_PIXELS) return;
  offered.add(photo.id);

  line = line.then(async () => {
    try {
      // The viewer loaded this address a moment ago, so it comes from the
      // browser's cache, not down the connection a second time.
      const res = await fetch(photoUrl(photo.id, "full"), { cache: "force-cache" });
      if (!res.ok) return;
      const view = await makeViewImage(await res.blob(), photo);
      if (view) await putView(photo.id, view);
    } catch {
      // A favour, not a duty: the next person to open the photo tries again.
    }
  });
}
