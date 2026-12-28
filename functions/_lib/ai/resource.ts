import { OAuthResourceServer, insufficientScope } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Env } from "../env";
import { authServer } from "./auth";
import { MCP_PATH, SCOPE_ADD, SCOPE_LOOK, aiAccess } from "./config";
import { activeConnection, type Connection } from "./connections";
import { buildAlbumTools } from "./tools";

const servers = new Map<string, OAuthResourceServer<Env, Connection>>();

// Checks who is asking before anything else runs. A token on its own is not
// enough: its connection has to be alive in the album's own database too, and
// what the tools get is that row, read fresh, not what the token remembers.
export function albumServer(origin: string, env: Env): OAuthResourceServer<Env, Connection> {
  const access = aiAccess(env);
  const key = `${access} ${origin}`;
  let server = servers.get(key);
  if (!server) {
    server = new OAuthResourceServer<Env, Connection>({
      resourceMetadata: { resource: `${origin}${MCP_PATH}`, authorization_servers: [origin] },
      // What an app should ask for. The person can still leave adding out.
      requiredScopes: access === "add" ? [SCOPE_LOOK, SCOPE_ADD] : [SCOPE_LOOK],
      validateToken: (requestEnv) => async (resource, token) => {
        const valid = await authServer(origin).validateToken<{ connectionId: string }>(resource, token, requestEnv);
        if (!valid) return null;
        const connection = await activeConnection(requestEnv, valid.props.connectionId);
        return connection && { ...valid, props: connection };
      },
      handler: {
        fetch(request, requestEnv, ctx) {
          if (!ctx.auth.scope.includes(SCOPE_LOOK)) return insufficientScope(ctx.auth, [SCOPE_LOOK]);
          const canAdd =
            aiAccess(requestEnv) === "add" && ctx.props.canAdd && ctx.auth.scope.includes(SCOPE_ADD);
          const handler = createMcpHandler(() =>
            buildAlbumTools({ env: requestEnv, origin, connection: ctx.props, canAdd })
          );
          return handler.fetch(request);
        },
      },
    });
    servers.set(key, server);
  }
  return server;
}
