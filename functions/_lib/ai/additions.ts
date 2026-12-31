import { onRequestPost as postComment } from "../../api/photos/[id]/comments";
import type { Env } from "../env";
import type { SessionPayload } from "../session";
import { addedToday, recordAddition, type Connection } from "./connections";
import { MAX_COMMENTS_PER_DAY, UPLOAD_TICKET_MS } from "./config";

// Adding things goes through the album's own routes, called with the person's
// identity, so every rule there (the upload deadline, the size and format
// limits, whose name goes on it) holds for an AI app without being written
// twice. The identity is always an ordinary person's, never the admin's, even
// when the admin is the one who connected the app.
export function sessionFor(connection: Connection): SessionPayload {
  return {
    uid: `p:${connection.personId}`,
    role: "guest",
    exp: Math.floor(Date.now() / 1000) + 60,
    name: connection.personName,
    named: true,
  };
}

export type RouteContext = Parameters<PagesFunction<Env>>[0];

export function routeContext(input: {
  env: Env;
  request: Request;
  params: Record<string, string>;
  session: SessionPayload;
}): RouteContext {
  return {
    env: input.env,
    request: input.request,
    params: input.params,
    data: { session: input.session },
  } as unknown as RouteContext;
}

export type Added = { ok: true; id: string } | { ok: false; reason: string };

export async function addComment(env: Env, connection: Connection, photoId: string, text: string): Promise<Added> {
  if ((await addedToday(env, connection.personId, "comment")) >= MAX_COMMENTS_PER_DAY) {
    return { ok: false, reason: "That's all the comments an AI app can add in a day. Try again tomorrow." };
  }
  const response = await postComment(
    routeContext({
      env,
      request: new Request("https://album.internal/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: text }),
      }),
      params: { id: photoId },
      session: sessionFor(connection),
    }) as Parameters<typeof postComment>[0]
  );
  const answer = (await response.json()) as { comment?: { id: string }; error?: string };
  if (!response.ok || !answer.comment) {
    return { ok: false, reason: answer.error ?? "The comment wasn't added." };
  }
  await recordAddition(env, connection, "comment", answer.comment.id);
  return { ok: true, id: answer.comment.id };
}

async function hash(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** A one-time address for one photo. The address is the permission, so it is short-lived. */
export async function openTicket(env: Env, connection: Connection, caption: string | null): Promise<string> {
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "");
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM ai_upload_tickets WHERE expires_at < ?`).bind(now),
    env.DB.prepare(
      `INSERT INTO ai_upload_tickets (token_hash, connection_id, caption, expires_at) VALUES (?, ?, ?, ?)`
    ).bind(await hash(token), connection.connectionId, caption, now + UPLOAD_TICKET_MS),
  ]);
  return token;
}

/** Takes a ticket out of use and says whose it was; null when it can't be used. */
export async function claimTicket(
  env: Env,
  token: string
): Promise<{ connectionId: string; caption: string | null; release: () => Promise<void> } | null> {
  const key = await hash(token);
  const now = Date.now();
  // One statement decides it, so two uploads racing for a ticket can't both win.
  const row = await env.DB.prepare(
    `UPDATE ai_upload_tickets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?
     RETURNING connection_id, caption`
  )
    .bind(now, key, now)
    .first<{ connection_id: string; caption: string | null }>();
  if (!row) return null;
  return {
    connectionId: row.connection_id,
    caption: row.caption,
    // A photo that was turned away can be put right and sent again.
    release: async () => {
      await env.DB.prepare(`UPDATE ai_upload_tickets SET used_at = NULL WHERE token_hash = ?`).bind(key).run();
    },
  };
}
