import type { Env } from "./_lib/env";

// Runs in front of every request, static assets and /api alike, since it sits
// at the Pages Functions root. request.cf.country is Cloudflare's edge
// geolocation (ISO 3166-1 alpha-2), set before the request reaches this code,
// so it can't be spoofed by a client header.
//
// Which countries may open the site is the ALLOWED_COUNTRIES var in
// wrangler.jsonc, e.g. "US,DE,AT,CH". Empty or unset means anywhere.
export const onRequest: PagesFunction<Env> = async (context) => {
  const allowed = (context.env.ALLOWED_COUNTRIES ?? "")
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
  const country = context.request.cf?.country;
  if (allowed.length > 0 && typeof country === "string" && !allowed.includes(country)) {
    return new Response("This site isn't available in your country.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return context.next();
};
