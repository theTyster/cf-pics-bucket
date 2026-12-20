import { fileDate } from "./fileDate";
import {
  ApiError,
  cancelVideoUpload,
  completeVideoUpload,
  createVideoUpload,
  type PhotoDTO,
  type UploadedPart,
} from "./api";
import { processVideo } from "./imageProcessing";
import { withRetry, xhrSend } from "./xhr";

const PART_CONCURRENCY = 2;
const PART_ATTEMPTS = 4;

// Some Android pickers hand back a File with an empty `type`. The extension is
// the only other thing we know, and guessing wrong is harmless — the server
// checks the type against its own allowlist either way.
const EXTENSION_TYPES: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  qt: "video/quicktime",
  webm: "video/webm",
};

export function videoMimeType(file: File): string {
  if (file.type) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[extension] ?? "";
}

/**
 * Uploads one video as an R2 multipart upload relayed through the Worker.
 *
 * A single request can't carry it: Cloudflare caps a request body at 100 MB,
 * which is well under a minute of phone 1080p. Slicing has a second payoff on
 * the kind of network a train or guesthouse has — a part that fails is 32 MiB to
 * redo, not the whole file.
 */
export async function uploadVideo(
  file: File,
  uploaderName: string,
  onProgress: (fraction: number) => void
): Promise<PhotoDTO> {
  const mimeType = videoMimeType(file);
  if (!mimeType) throw new ApiError("We can't tell what kind of video this is.", 400);

  // The poster is drawn before anything is sent, so a clip we can't read at all
  // fails in a second rather than after uploading a gigabyte.
  const poster = await processVideo(file);

  const { id, uploadId, partSize } = await createVideoUpload({
    bytes: file.size,
    width: poster.width,
    height: poster.height,
    durationMs: poster.durationMs,
    mimeType,
    uploaderName,
    takenAt: (await fileDate(file, false))?.takenAt,
  });

  try {
    const parts = await uploadParts(file, id, uploadId, partSize, onProgress);
    const { photo } = await completeVideoUpload(id, uploadId, parts, poster.thumb);
    onProgress(1);
    return photo;
  } catch (err) {
    // Best effort: R2 expires abandoned multipart uploads after seven days on
    // its own, so a failed cleanup costs storage rather than correctness.
    await cancelVideoUpload(id, uploadId).catch(() => {});
    throw err;
  }
}

async function uploadParts(
  file: File,
  id: string,
  uploadId: string,
  partSize: number,
  onProgress: (fraction: number) => void
): Promise<UploadedPart[]> {
  const partCount = Math.max(1, Math.ceil(file.size / partSize));
  const parts = new Array<UploadedPart>(partCount);
  // Bytes confirmed sent per part, so a part that fails and retries rewinds its
  // own contribution instead of letting the bar run past 100%.
  const sent = new Array<number>(partCount).fill(0);

  const report = () => {
    const total = sent.reduce((a, b) => a + b, 0);
    onProgress(file.size ? Math.min(1, total / file.size) : 1);
  };

  let next = 0;
  async function worker() {
    while (next < partCount) {
      const index = next++;
      const blob = file.slice(index * partSize, Math.min((index + 1) * partSize, file.size));
      parts[index] = await putPartWithRetry(id, uploadId, index + 1, blob, (bytes) => {
        sent[index] = bytes;
        report();
      });
      sent[index] = blob.size;
      report();
    }
  }

  await Promise.all(Array.from({ length: Math.min(PART_CONCURRENCY, partCount) }, worker));
  return parts;
}

async function putPartWithRetry(
  id: string,
  uploadId: string,
  partNumber: number,
  blob: Blob,
  onBytes: (bytes: number) => void
): Promise<UploadedPart> {
  const part = await withRetry(
    PART_ATTEMPTS,
    () =>
      xhrSend<{ partNumber?: number; etag?: string }>({
        method: "PUT",
        url: `/api/videos/${id}/parts/${partNumber}?uploadId=${encodeURIComponent(uploadId)}`,
        body: blob,
        onBytes,
      }),
    // A part that failed rewinds its share of the progress bar before it retries.
    () => onBytes(0)
  );
  if (!part.etag) throw new ApiError("That part didn't upload.", 502);
  return { partNumber: part.partNumber ?? partNumber, etag: part.etag };
}
