import { OAuthAuthorizationServer } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../env";
import { MCP_PATH, SCOPE_ADD, SCOPE_LOOK, SCOPE_STAY, knownApp } from "./config";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

// Built once per address: the live album's, or a local one while testing.
const servers = new Map<string, OAuthAuthorizationServer<Env>>();

// The part that hands out and checks tokens, all of it Cloudflare's library.
// Who the person is and whether they agree is decided in functions/authorize.ts.
export function authServer(origin: string): OAuthAuthorizationServer<Env> {
  let server = servers.get(origin);
  if (!server) {
    server = new OAuthAuthorizationServer<Env>({
      issuer: origin,
      resources: [`${origin}${MCP_PATH}`],
      scopesSupported: [SCOPE_LOOK, SCOPE_ADD, SCOPE_STAY],
      // How Claude, ChatGPT and Grok say who they are. Needs the compatibility flag
      // global_fetch_strictly_public, set in wrangler.jsonc.
      clientIdMetadataDocumentEnabled: true,
      // The older way, still what Gemini uses.
      clientRegistrationEndpoint: "/oauth/register",
      clientRegistrationTTL: 90 * DAY,
      clientRegistrationCallback: ({ clientMetadata }) => {
        const uris = clientMetadata.redirect_uris;
        if (Array.isArray(uris) && uris.some((uri) => typeof uri === "string" && knownApp(uri))) return;
        return {
          code: "invalid_redirect_uri",
          description: "This album only connects to Claude, Gemini, Grok and ChatGPT.",
          status: 400,
        };
      },
      accessTokenTTL: HOUR,
      // A connection nobody uses for two months has to be made again.
      refreshTokenTTL: 60 * DAY,
      refreshTokenIdleTTL: 60 * DAY,
    });
    servers.set(origin, server);
  }
  return server;
}

// The library wants a Worker's execution context; a Pages Function has the one
// part of it that is used.
export function executionContext(context: { waitUntil(promise: Promise<unknown>): void }): ExecutionContext {
  return {
    waitUntil: (promise: Promise<unknown>) => context.waitUntil(promise),
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext;
}
