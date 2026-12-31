import { AuthorizationError, CimdFetchError, type AuthRequest, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Env } from "./_lib/env";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  checkPassword,
  createSession,
  parseCookie,
  sessionCookieHeader,
  verifySession,
  type SessionPayload,
} from "./_lib/session";
import { authServer } from "./_lib/ai/auth";
import { SCOPE_ADD, SCOPE_LOOK, SCOPE_STAY, aiAccess, aiOrigin, knownApp } from "./_lib/ai/config";
import { openConnection, personIdOf } from "./_lib/ai/connections";
import { consentPage, messagePage, namePage, pageResponse, passwordPage } from "./_lib/ai/pages";

// Connecting an AI app to the album. The app sends the person here; they give
// the album password, pick their name, and say yes or no. An app never sees
// the password, and what it gets back works only for this one person.
//
// Someone already signed in to the album in this browser goes straight to the
// question. The library checks the app's request and keeps the question from
// being forged; this file decides who is asking and what they agreed to.

interface PersonRow {
  id: string;
  name: string;
  ai_off: number;
}

const START_AGAIN = "Go back to your AI app and start again from there.";

export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  const origin = aiOrigin(request);
  const access = aiAccess(env);
  if (!origin || access === "off") {
    return pageResponse("Not switched on", messagePage("Not switched on", "This album isn't open to AI apps."), {
      status: 404,
    });
  }
  if (request.method !== "GET" && request.method !== "POST") return new Response(null, { status: 405 });
  const url = new URL(request.url);
  const secure = url.protocol === "https:";
  // Back to this same address, as a fresh page with whatever changed.
  const again = (session: SessionPayload | null, secret: string) => reload(url, session, secret, secure);

  const oauth = authServer(origin).getOAuthApi(env);
  const token = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE);
  const session = token ? await verifySession(token, env.SESSION_SECRET) : null;

  try {
    if (request.method === "POST") {
      // Only this page's own forms count, not one on some other site.
      if (request.headers.get("Origin") !== origin) {
        return pageResponse("Start again", messagePage("Start again", START_AGAIN), { status: 403 });
      }
      const form = await request.formData();
      const step = form.get("step");

      if (step === "password") {
        const role = checkPassword(String(form.get("password") ?? ""), env.GUEST_PASSWORD, env.ADMIN_PASSWORD);
        if (role) {
          const previous = token ? await verifySession(token, env.SESSION_SECRET, { ignoreExpiry: true }) : null;
          return again(
            {
              uid: previous?.uid ?? crypto.randomUUID(),
              role,
              exp: expiry(),
              name: previous?.name,
              named: previous?.named,
              device: previous?.device,
            },
            env.SESSION_SECRET
          );
        }
        const app = await askingApp(oauth, await oauth.parseAuthRequest(asGet(request)));
        if (!app) return unknownApp();
        return pageResponse("Connect an AI app", passwordPage(app.name, true), { status: 401 });
      }

      if (step === "name" && session) {
        const person = await findPerson(env.DB, String(form.get("person") ?? ""));
        const device = session.device ?? (personIdOf(session) ? crypto.randomUUID() : session.uid);
        return again(
          person
            ? { uid: `p:${person.id}`, role: session.role, exp: expiry(), name: person.name, named: true, device }
            : session,
          env.SESSION_SECRET
        );
      }

      if (step === "switch" && session) {
        const device = session.device ?? crypto.randomUUID();
        return again({ uid: device, role: session.role, exp: expiry(), device }, env.SESSION_SECRET);
      }

      if (step === "answer") {
        const handle = String(form.get("handle") ?? "");
        if (form.get("answer") !== "yes") {
          const denied = await oauth.denyConsent(request, handle);
          return new Response(null, { status: 302, headers: denied.headers });
        }
        // The yes has to come from the person the question was put to: names
        // can be switched in another tab while it is on screen.
        const person = await findPerson(env.DB, personIdOf(session) ?? "");
        if (!person || person.id !== form.get("person")) return again(session, env.SESSION_SECRET);
        if (person.ai_off) return switchedOff(person.name);

        const canAdd = access === "add" && form.get("add") === "yes";
        const scope = canAdd ? [SCOPE_LOOK, SCOPE_ADD, SCOPE_STAY] : [SCOPE_LOOK, SCOPE_STAY];
        const approved = await oauth.approveConsent(request, handle, { scope });
        const app = await askingApp(oauth, approved.request);
        if (!app) return unknownApp();
        const connectionId = await openConnection(env, {
          personId: person.id,
          appName: app.name,
          appHost: app.onThisComputer ? "a computer" : app.host,
          canAdd,
        });
        const { redirectTo } = await oauth.completeAuthorization({
          request: approved.request,
          userId: person.id,
          metadata: { connectionId },
          scope,
          props: { connectionId },
          // Someone may use two apps, or one app on two accounts. Each is its
          // own connection, listed and ended on its own.
          revokeExistingGrants: false,
        });
        approved.headers.set("Location", redirectTo);
        return new Response(null, { status: 302, headers: approved.headers });
      }

      return again(session, env.SESSION_SECRET);
    }

    const authRequest = await oauth.parseAuthRequest(request);
    const app = await askingApp(oauth, authRequest);
    if (!app) return unknownApp();

    if (!session) return pageResponse("Connect an AI app", passwordPage(app.name, false));
    const person = await findPerson(env.DB, personIdOf(session) ?? "");
    if (!person) {
      const { results } = await env.DB.prepare(`SELECT id, name FROM people ORDER BY name COLLATE NOCASE`).all<{
        id: string;
        name: string;
      }>();
      return pageResponse("Who are you?", namePage(app.name, results));
    }
    if (person.ai_off) return switchedOff(person.name);

    const consent = await oauth.beginConsent(authRequest);
    return pageResponse(
      "Connect an AI app",
      consentPage({
        appName: app.name,
        appHost: app.host,
        onThisComputer: app.onThisComputer,
        person,
        mayAdd: access === "add",
        handle: consent.handle,
      }),
      { headers: consent.headers }
    );
  } catch (error) {
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      return pageResponse("Start again", messagePage("That didn't work", START_AGAIN), { status: 400 });
    }
    throw error;
  }
};

// Which app is asking, or null when the album doesn't know where its access
// would go.
async function askingApp(
  oauth: OAuthHelpers,
  authRequest: AuthRequest
): Promise<{ name: string; host: string; onThisComputer: boolean } | null> {
  const known = knownApp(authRequest.redirectUri);
  if (!known) return null;
  const said = await oauth.describeConsent(authRequest);
  return { name: known.name ?? said.clientName, host: said.redirectHost, onThisComputer: known.onThisComputer };
}

function expiry(): number {
  return Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
}

// The library reads an app's request from a GET. A form on this page posts to
// the same address, so the request is all still there.
function asGet(request: Request): Request {
  return new Request(request.url, { headers: request.headers });
}

async function reload(url: URL, session: SessionPayload | null, secret: string, secure: boolean): Promise<Response> {
  const headers = new Headers({ location: url.pathname + url.search, "cache-control": "no-store" });
  if (session) headers.set("Set-Cookie", sessionCookieHeader(await createSession(session, secret), secure));
  return new Response(null, { status: 303, headers });
}

async function findPerson(db: D1Database, id: string): Promise<PersonRow | null> {
  if (!id) return null;
  return db.prepare(`SELECT id, name, ai_off FROM people WHERE id = ?`).bind(id).first<PersonRow>();
}

function switchedOff(name: string): Response {
  return pageResponse(
    "Not switched on",
    messagePage("Not switched on for you", `Whoever runs the album has switched AI apps off for ${name}.`),
    { status: 403 }
  );
}

function unknownApp(): Response {
  return pageResponse(
    "Unknown app",
    messagePage(
      "This isn't an app the album knows",
      "The album only connects to Claude, Gemini, Grok and ChatGPT. If someone sent you this link, don't go on."
    ),
    { status: 400 }
  );
}
