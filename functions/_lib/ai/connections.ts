import type { Env } from "../env";
import type { SessionPayload } from "../session";
import { authServer } from "./auth";

export interface Connection {
  connectionId: string;
  personId: string;
  personName: string;
  canAdd: boolean;
}

export interface ConnectionDTO {
  id: string;
  personName: string;
  appName: string;
  appHost: string;
  canAdd: boolean;
  createdAt: number;
  lastUsedAt: number | null;
}

interface ActiveRow {
  id: string;
  person_id: string;
  name: string;
  can_add: number;
  last_used_at: number | null;
}

const TOUCH_MS = 60 * 60 * 1000;

// Is this connection still allowed? Asked on every request an app makes, so
// ending a connection, switching a person off or taking their name off the
// list each stops it at once.
export async function activeConnection(env: Env, id: string): Promise<Connection | null> {
  const row = await env.DB.prepare(
    `SELECT c.id, c.person_id, p.name, c.can_add, c.last_used_at
       FROM ai_connections c JOIN people p ON p.id = c.person_id
      WHERE c.id = ? AND c.ended_at IS NULL AND p.ai_off = 0`
  )
    .bind(id)
    .first<ActiveRow>();
  if (!row) return null;

  const now = Date.now();
  if (!row.last_used_at || now - row.last_used_at > TOUCH_MS) {
    await env.DB.prepare(`UPDATE ai_connections SET last_used_at = ? WHERE id = ?`).bind(now, id).run();
  }
  return { connectionId: row.id, personId: row.person_id, personName: row.name, canAdd: row.can_add === 1 };
}

export async function openConnection(
  env: Env,
  input: { personId: string; appName: string; appHost: string; canAdd: boolean }
): Promise<string> {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO ai_connections (id, person_id, app_name, app_host, can_add, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(id, input.personId, input.appName.slice(0, 80), input.appHost, input.canAdd ? 1 : 0, Date.now())
    .run();
  return id;
}

export async function listConnections(env: Env, personId: string | null): Promise<ConnectionDTO[]> {
  const { results } = await env.DB.prepare(
    `SELECT c.id, p.name, c.app_name, c.app_host, c.can_add, c.created_at, c.last_used_at
       FROM ai_connections c JOIN people p ON p.id = c.person_id
      WHERE c.ended_at IS NULL AND (? IS NULL OR c.person_id = ?)
      ORDER BY p.name COLLATE NOCASE, c.created_at DESC`
  )
    .bind(personId, personId)
    .all<{
      id: string;
      name: string;
      app_name: string;
      app_host: string;
      can_add: number;
      created_at: number;
      last_used_at: number | null;
    }>();
  return results.map((row) => ({
    id: row.id,
    personName: row.name,
    appName: row.app_name,
    appHost: row.app_host,
    canAdd: row.can_add === 1,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  }));
}

export async function connectionOwner(env: Env, id: string): Promise<string | null> {
  const row = await env.DB.prepare(`SELECT person_id FROM ai_connections WHERE id = ? AND ended_at IS NULL`)
    .bind(id)
    .first<{ person_id: string }>();
  return row?.person_id ?? null;
}

// Ending a connection. The row is what stops it; clearing the app's stored
// sign-in afterwards is tidying, so a failure there changes nothing.
export async function endConnections(
  env: Env,
  origin: string | null,
  personId: string,
  connectionId: string | null
): Promise<void> {
  await env.DB.prepare(
    `UPDATE ai_connections SET ended_at = ? WHERE person_id = ? AND ended_at IS NULL AND (? IS NULL OR id = ?)`
  )
    .bind(Date.now(), personId, connectionId, connectionId)
    .run();
  if (!origin) return;
  try {
    const oauth = authServer(origin).getOAuthApi(env);
    const { items } = await oauth.listUserGrants(personId, { limit: 100 });
    for (const grant of items) {
      const from = (grant.metadata as { connectionId?: string } | null)?.connectionId;
      if (connectionId === null || from === connectionId) await oauth.revokeGrant(grant.id, personId);
    }
  } catch {
    // Left to expire on its own. It opens nothing without its row.
  }
}

/** The id in `people` of whoever this browser is signed in as; null for a guest. */
export function personIdOf(session: SessionPayload | null): string | null {
  return session && session.uid.startsWith("p:") ? session.uid.slice(2) : null;
}

export async function addedToday(env: Env, personId: string, kind: "photo" | "comment"): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total FROM ai_additions WHERE person_id = ? AND kind = ? AND created_at > ?`
  )
    .bind(personId, kind, Date.now() - 24 * 60 * 60 * 1000)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

export async function recordAddition(
  env: Env,
  connection: Connection,
  kind: "photo" | "comment",
  itemId: string
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO ai_additions (item_id, kind, connection_id, person_id, created_at) VALUES (?, ?, ?, ?, ?)`
  )
    .bind(itemId, kind, connection.connectionId, connection.personId, Date.now())
    .run();
}
