// Who added what, for the album's "Added by" filter.
//
// It goes by the name shown with an item, not by the identity behind it: that
// is what people see, it still works for someone taken off the names list, and
// a guest's device id never has to leave the server.

export interface Uploader {
  // Null stands for everything that was added without a name.
  name: string | null;
  items: number;
}

/** The SQL condition for "added by this name"; an empty name means "no name given". */
export function uploadedBy(name: string): { where: string; params: string[] } {
  const wanted = name.trim();
  if (!wanted) return { where: "COALESCE(uploader_name, '') = ''", params: [] };
  return { where: "uploader_name = ? COLLATE NOCASE", params: [wanted] };
}

export async function listUploaders(db: D1Database): Promise<Uploader[]> {
  const { results } = await db
    .prepare(
      `SELECT NULLIF(uploader_name, '') AS name, COUNT(*) AS items
         FROM photos
        WHERE deleted_at IS NULL AND status = 'ready'
        GROUP BY COALESCE(uploader_name, '') COLLATE NOCASE
        ORDER BY name IS NULL, name COLLATE NOCASE`
    )
    .all<Uploader>();
  return results;
}
