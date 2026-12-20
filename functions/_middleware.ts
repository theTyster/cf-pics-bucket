// Runs in front of every request — static assets and /api alike — since it
// sits at the Pages Functions root. request.cf.country is Cloudflare's edge
// geolocation (ISO 3166-1 alpha-2), set before the request reaches this code,
// so it can't be spoofed by a client header.
// Home plus the countries the trip passes through (Germany, Austria,
// Switzerland), so the album opens on the road as well as back home.
const ALLOWED_COUNTRIES = new Set(["US", "DE", "AT", "CH"]);

export const onRequest: PagesFunction = async (context) => {
  const country = context.request.cf?.country;
  if (country && !ALLOWED_COUNTRIES.has(country)) {
    return new Response("This site isn't available in your country.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return context.next();
};
