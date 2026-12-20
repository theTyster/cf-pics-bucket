import type { Env } from "./env";
import { origKey } from "./media";
import { EXIF_HEAD_BYTES, inspectTakenAt } from "../../shared/takenAt";

// Photos stored before the album sorted by capture time have `taken_source`
// NULL: nobody has looked inside the file yet. The originals are kept exactly
// as the camera wrote them, so the capture time is still in there. This reads
// the first part of a few such files, files what it finds, and marks each one
// as looked at so it is never read twice. The feed endpoint runs it after
// answering, so the backlog clears itself over a few page loads with nobody
// having to press anything.
const BATCH = 12;

export async function backfillTakenAt(env: Env): Promise<void> {
  try {
    const { results } = await env.DB.prepare(
      `SELECT id, kind FROM photos
        WHERE taken_source IS NULL AND deleted_at IS NULL AND status = 'ready'
        LIMIT ?`
    )
      .bind(BATCH)
      .all<{ id: string; kind: string }>();

    const now = Date.now();
    await Promise.all(
      results.map(async ({ id, kind }) => {
        let takenAt: number | null = null;
        // What was found when there is no time, kept in `taken_source` after
        // "upload:" so a photo that stayed at its upload time says why.
        let note = "video";
        if (kind !== "video") {
          const head = await env.PHOTOS.get(origKey(id), { range: { offset: 0, length: EXIF_HEAD_BYTES } });
          if (!head) {
            note = "file not found";
          } else {
            const bytes = await head.arrayBuffer();
            const reading = await inspectTakenAt(bytes, now);
            takenAt = reading.takenAt;
            note = `${reading.note}; ${bytes.byteLength} bytes read`;
          }
        }
        if (takenAt !== null) {
          await env.DB.prepare(
            `UPDATE photos SET taken_at = ?, taken_source = 'exif' WHERE id = ? AND taken_source IS NULL`
          )
            .bind(takenAt, id)
            .run();
        } else {
          await env.DB.prepare(
            `UPDATE photos SET taken_source = ?, taken_at = COALESCE(taken_at, created_at)
              WHERE id = ? AND taken_source IS NULL`
          )
            .bind(`upload: ${note}`.slice(0, 120), id)
            .run();
        }
      })
    );
  } catch {
    // Best effort: whatever was not reached is picked up on a later page load.
  }
}
