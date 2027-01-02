import type { Env } from "../_lib/env";
import { json } from "../_lib/json";
import { listUploaders } from "../_lib/uploaders";

// Everyone who has something in the album, and how much. Behind the album
// password like everything else under /api.
export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  return json({ uploaders: await listUploaders(env.DB) });
};
