// When a photo was taken, read from the EXIF block a camera writes into the
// file. Shared by the browser (before an upload) and the server (for photos
// already stored), so both read the same tags the same way. The parsing itself
// is exifr's; this file only chooses the tags and turns them into a time.

// EXIF sits at the front of the file; this much is plenty to find it without
// reading a whole 10 MB photo.
export const EXIF_HEAD_BYTES = 512 * 1024;

const EARLIEST = Date.UTC(2000, 0, 1);
const DAY_MS = 24 * 60 * 60 * 1000;

// exifr hands a date back as a Date built from the camera's wall-clock time in
// whatever zone this code happens to run in (the phone's, or UTC on the
// server). Reading it back with the same zone's getters recovers the wall-clock
// time exactly, wherever this runs, in the form EXIF wrote it.
function wallClock(stamp: unknown): unknown {
  if (!(stamp instanceof Date) || Number.isNaN(stamp.getTime())) return stamp;
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    `${stamp.getFullYear()}:${two(stamp.getMonth() + 1)}:${two(stamp.getDate())} ` +
    `${two(stamp.getHours())}:${two(stamp.getMinutes())}:${two(stamp.getSeconds())}`
  );
}

/** A time worth trusting as "when this was taken": not before 2000, not in the future. */
export function plausibleTakenAt(value: unknown, now: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= EARLIEST && rounded <= now + DAY_MS ? rounded : null;
}

/**
 * EXIF writes the camera's wall-clock time ("2026:12:19 14:03:22") and, on
 * phones, the offset from UTC beside it ("+01:00"). With the offset this is the
 * exact moment. Without one the wall-clock time is read as if it were UTC,
 * which is still the same for every reader and keeps one camera's photos in
 * order.
 */
export function exifTime(stamp: unknown, offset: unknown): number | null {
  if (typeof stamp !== "string") return null;
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(stamp);
  if (!m) return null;
  const [year, month, day, hour, minute, second] = m.slice(1).map(Number);
  let time = Date.UTC(year, month - 1, day, hour, minute, second);
  if (typeof offset === "string") {
    const o = /^([+-])(\d{2}):?(\d{2})$/.exec(offset.trim());
    if (o) time -= (o[1] === "-" ? -1 : 1) * (Number(o[2]) * 60 + Number(o[3])) * 60 * 1000;
  }
  return Number.isFinite(time) ? time : null;
}

export interface TakenReading {
  takenAt: number | null;
  /** Why there is no time, in a few words; kept beside the photo so a miss can be understood later. */
  note: string;
}

/** The capture time in the first bytes of a photo, with what was found when there is none. */
export async function inspectTakenAt(head: ArrayBuffer, now: number): Promise<TakenReading> {
  try {
    // Loaded only when a photo is actually read, so nothing else waits on it
    // and a problem inside it can only ever cost this one answer.
    const { parse } = await import("exifr/dist/lite.esm.mjs");
    // No options on purpose: asking exifr's lite build for particular tags
    // throws inside it, while its defaults read the EXIF block as is.
    const tags = await parse(head);
    if (!tags) return { takenAt: null, note: "no exif tags" };
    const stamp = tags.DateTimeOriginal ?? tags.CreateDate;
    if (stamp === undefined) return { takenAt: null, note: `no date tag (${Object.keys(tags).length} tags)` };
    const time = exifTime(wallClock(stamp), tags.OffsetTimeOriginal ?? tags.OffsetTimeDigitized ?? tags.OffsetTime);
    const takenAt = plausibleTakenAt(time, now);
    return takenAt !== null ? { takenAt, note: "ok" } : { takenAt: null, note: `unreadable date (${String(stamp)})`.slice(0, 80) };
  } catch (err) {
    return { takenAt: null, note: `error (${err instanceof Error ? err.message : String(err)})`.slice(0, 80) };
  }
}

/** The capture time in the first bytes of a photo, or null when it has none. */
export async function readTakenAt(head: ArrayBuffer, now: number): Promise<number | null> {
  return (await inspectTakenAt(head, now)).takenAt;
}
