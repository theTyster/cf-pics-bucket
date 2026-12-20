import { EXIF_HEAD_BYTES, plausibleTakenAt, readTakenAt } from "@/shared/takenAt";

export interface FileDate {
  takenAt: number;
  takenSource: "exif" | "file";
}

// When a picked file was taken, as well as the browser can tell: the capture
// time inside a photo if it has one, otherwise the date on the file itself.
// Read here, before upload, because a photo that has to be converted (an
// iPhone HEIC) loses its EXIF block in the conversion.
export async function fileDate(file: File, isPhoto: boolean): Promise<FileDate | null> {
  const now = Date.now();
  if (isPhoto) {
    try {
      const exif = await readTakenAt(await file.slice(0, EXIF_HEAD_BYTES).arrayBuffer(), now);
      if (exif !== null) return { takenAt: exif, takenSource: "exif" };
    } catch {
      // Fall through to the file's own date.
    }
  }
  const modified = plausibleTakenAt(file.lastModified, now);
  return modified !== null ? { takenAt: modified, takenSource: "file" } : null;
}
