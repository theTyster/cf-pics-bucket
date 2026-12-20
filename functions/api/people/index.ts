import type { Env } from "../../_lib/env";
import { getSession } from "../../_lib/session";
import { json, errorJson } from "../../_lib/json";

// Adding a name to the album's list of people. Admin only.
export const onRequestPost: PagesFunction<Env> = async ({ request, env, data }) => {
  if (getSession(data).role !== "admin") return errorJson("Only the album's admin can change the names.", 403);

  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid request", 400);
  }
  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ").slice(0, 40) : "";
  if (!name) return errorJson("Type a name first.", 400);

  const id = crypto.randomUUID();
  try {
    await env.DB.prepare(`INSERT INTO people (id, name, created_at) VALUES (?, ?, ?)`)
      .bind(id, name, Date.now())
      .run();
  } catch {
    return errorJson("That name is already on the list.", 409);
  }
  return json({ person: { id, name } });
};
