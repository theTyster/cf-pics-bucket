export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  GUEST_PASSWORD: string;
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  UPLOAD_DEADLINE: string;
  // Short id for this album, used in download file names.
  SITE_SLUG?: string;
  // Comma-separated ISO country codes that may open the site; empty or unset
  // means anywhere.
  ALLOWED_COUNTRIES?: string;
  // AI apps (see _lib/ai/config.ts). Both have to be there for any of it to
  // answer: the namespace the sign-in library keeps its tokens in, and the
  // switch, "look" or "add".
  OAUTH_KV?: KVNamespace;
  AI_ACCESS?: string;
}
