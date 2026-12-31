import type { Env } from "../../../_lib/env";
import { getSession } from "../../../_lib/session";
import { json } from "../../../_lib/json";
import { aiAccess } from "../../../_lib/ai/config";
import { listConnections, personIdOf } from "../../../_lib/ai/connections";

// The connected AI apps: a person sees their own, the admin sees everyone's
// and who is switched off.
export const onRequestGet: PagesFunction<Env> = async ({ env, data }) => {
  const session = getSession(data);
  const access = aiAccess(env);
  const isAdmin = session.role === "admin";
  const personId = personIdOf(session);
  if (access === "off") return json({ access, name: session.name ?? null, isAdmin, connections: [], people: [] });

  const connections = isAdmin || personId ? await listConnections(env, isAdmin ? null : personId) : [];
  const people = isAdmin
    ? (
        await env.DB.prepare(`SELECT id, name, ai_off FROM people ORDER BY name COLLATE NOCASE`).all<{
          id: string;
          name: string;
          ai_off: number;
        }>()
      ).results.map((person) => ({ id: person.id, name: person.name, allowed: person.ai_off === 0 }))
    : [];
  return json({ access, name: session.name ?? null, isAdmin, connections, people });
};
