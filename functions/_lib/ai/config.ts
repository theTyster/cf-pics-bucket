import { site } from "../../../site.config";
import type { Env } from "../env";
import { isConfigured } from "../slideshow";

// AI apps talking to the album (MCP). Off unless two things are both true: the
// KV namespace the sign-in library needs is bound, and AI_ACCESS says so. That
// makes AI_ACCESS the one switch: "off", "look" (see photos and comments) or
// "add" (also add photos and comments as the person who connected).
export type AiAccess = "off" | "look" | "add";

export function aiAccess(env: Env): AiAccess {
  if (!env.OAUTH_KV || !isConfigured(env)) return "off";
  return env.AI_ACCESS === "look" || env.AI_ACCESS === "add" ? env.AI_ACCESS : "off";
}

export const SCOPE_LOOK = "album:look";
export const SCOPE_ADD = "album:add";
export const SCOPE_STAY = "offline_access";

export const MCP_PATH = "/mcp";

// The address the album answers AI apps on, or null when this request came in
// some other way. The project's pages.dev address reaches the same code without
// passing the domain's own firewall rules, so nothing here answers there.
export function aiOrigin(request: Request): string | null {
  const url = new URL(request.url);
  if (url.origin === new URL(site.url).origin) return url.origin;
  return isLoopback(url) ? url.origin : null;
}

export function isLoopback(url: URL): boolean {
  return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
}

// Where access may be sent. Someone could otherwise make up an app, name it
// "Claude", and send a relative a link that asks to connect it. Only addresses
// that belong to these apps are accepted, whatever an app calls itself.
// A path ending in "*" stands for everything that starts that way.
const APP_CALLBACKS = [
  { name: "Claude", host: "claude.ai", path: "/api/mcp/auth_callback" },
  { name: "Claude", host: "claude.com", path: "/api/mcp/auth_callback" },
  // Gemini. The rest of that Google address is every other developer's, so
  // only the part it uses for apps people add themselves counts.
  { name: "Gemini", host: "oauth-redirect.googleusercontent.com", path: "/r/user_bound_custom-mcp-*" },
  // ChatGPT on the web, which only some of its plans may use for this (see the
  // README). Its desktop app comes in through the person's own computer, below.
  { name: "ChatGPT", host: "chatgpt.com", path: "/connector*" },
  // Grok. Exactly the two addresses it publishes for itself, at
  // grok.com/oauth/mcp-client.json. "Grok Bot" is another product, signs in
  // through other addresses, and is not let in.
  { name: "Grok", host: "grok.com", path: "/connectors-oauth-exchange-code/" },
  { name: "Grok", host: "console.x.ai", path: "/connectors-oauth-exchange-code/" },
] as const;

// Which app an address belongs to; null for one the album doesn't know. The
// name comes from here, not from what the app calls itself, so the name on the
// page someone says yes to is one the album can stand behind.
export function knownApp(redirectUri: string): { name: string | null; onThisComputer: boolean } | null {
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return null;
  }
  // An app on the person's own computer, such as ChatGPT's app or Claude Code. Anything there
  // could have asked, so the page says so instead of vouching for a name.
  if (isLoopback(url)) return { name: null, onThisComputer: true };
  if (url.protocol !== "https:" || url.port !== "") return null;
  const app = APP_CALLBACKS.find((known) => known.host === url.hostname && pathMatches(known.path, url));
  return app ? { name: app.name, onThisComputer: false } : null;
}

function pathMatches(known: string, url: URL): boolean {
  if (known.endsWith("*")) return url.pathname.startsWith(known.slice(0, -1));
  return url.pathname === known && url.search === "" && url.hash === "";
}

// What one person's apps can add in 24 hours. Far above what anyone means to
// add by asking, low enough that an app stuck in a loop stays cheap to undo.
export const MAX_COMMENTS_PER_DAY = 100;
export const MAX_PHOTOS_PER_DAY = 60;

export const UPLOAD_TICKET_MS = 15 * 60 * 1000;
