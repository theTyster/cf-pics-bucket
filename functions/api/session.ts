import type { Env } from "../_lib/env";
import {
  createSession,
  getSession,
  sessionCookieHeader,
  SESSION_TTL_SECONDS,
  type SessionPayload,
} from "../_lib/session";
import { json, errorJson } from "../_lib/json";
import { aiAccess } from "../_lib/ai/config";

interface PersonRow {
  id: string;
  name: string;
}

async function listPeople(db: D1Database): Promise<PersonRow[]> {
  const { results } = await db.prepare(`SELECT id, name FROM people ORDER BY name COLLATE NOCASE`).all<PersonRow>();
  return results;
}

function describe(session: SessionPayload, people: PersonRow[], env: Env) {
  return {
    role: session.role,
    name: session.name ?? null,
    named: session.named === true,
    people,
    ai: aiAccess(env) !== "off",
  };
}

// Who this visitor is, and the names they can pick from. Behind the album
// password like everything else, so the list of names is never public.
export const onRequestGet: PagesFunction<Env> = async ({ env, data }) => {
  return json(describe(getSession(data), await listPeople(env.DB), env));
};

// "I am this person" or "I am a guest". Reissues the session cookie.
export const onRequestPost: PagesFunction<Env> = async ({ request, env, data }) => {
  const session = getSession(data);

  let body: { personId?: string | null };
  try {
    body = await request.json();
  } catch {
    return errorJson("Invalid request", 400);
  }

  const device = session.device ?? (session.uid.startsWith("p:") ? crypto.randomUUID() : session.uid);
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  let next: SessionPayload;

  if (typeof body.personId === "string" && body.personId) {
    const person = await env.DB.prepare(`SELECT id, name FROM people WHERE id = ?`)
      .bind(body.personId)
      .first<PersonRow>();
    if (!person) return errorJson("That name isn't on the list any more.", 404);
    next = { uid: `p:${person.id}`, role: session.role, exp, name: person.name, named: true, device };
  } else {
    next = { uid: device, role: session.role, exp, named: true, device };
  }

  const token = await createSession(next, env.SESSION_SECRET);
  const secure = new URL(request.url).protocol === "https:";
  return json(describe(next, await listPeople(env.DB), env), {
    headers: { "Set-Cookie": sessionCookieHeader(token, secure) },
  });
};
