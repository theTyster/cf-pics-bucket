import { html } from "hono/html";
import { site } from "../../../site.config";

// The pages someone sees while connecting an AI app. Plain forms with no
// script, so they work in whatever small browser window the app opens. `html`
// escapes everything put into it, which matters here: an app's name is
// whatever the app says it is.
type Html = ReturnType<typeof html>;

const STYLE = `
  :root { color-scheme: dark; font-size: 112.5%; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 2.5rem 1.5rem;
    background: #101a15; color: #f3efe6; font: 1rem/1.5 system-ui, sans-serif; }
  main { width: 100%; max-width: 22rem; }
  h1 { margin: 0 0 .75rem; font: 300 1.9rem/1.2 Georgia, serif; }
  p { margin: 0 0 1rem; }
  .dim { color: #9daa9f; }
  .alarm { color: #f0908a; }
  label { display: block; margin: 0 0 .4rem; }
  label.tick { display: flex; gap: .75rem; align-items: flex-start; margin: 0 0 1rem; }
  label.tick input { width: 1.4rem; height: 1.4rem; margin-top: .1rem; flex: none; accent-color: #d9a441; }
  input[type=password] { width: 100%; padding: .8rem; margin: 0 0 1rem; font: inherit; color: inherit;
    background: #0a120e; border: 1px solid #2c3f35; border-radius: 2px; }
  button { width: 100%; padding: .85rem 1rem; margin: 0 0 .6rem; font: inherit; border-radius: 2px;
    border: 1px solid #2c3f35; background: #18261f; color: #f3efe6; text-align: left; }
  button.go { background: #d9a441; border-color: #d9a441; color: #101a15; font-weight: 600; text-align: center; }
  button.no { text-align: center; }
  button.link { width: auto; padding: 0; border: 0; background: none; color: #d9a441; text-decoration: underline; }
  ul { margin: 0 0 1rem; padding-left: 1.1rem; }
  :focus-visible { outline: 2px solid #d9a441; outline-offset: 2px; }
`;

export function pageResponse(title: string, body: Html, init: { status?: number; headers?: Headers } = {}): Response {
  const headers = init.headers ?? new Headers();
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-frame-options", "DENY");
  headers.set("x-content-type-options", "nosniff");
  // The address of this page holds the app's request; it goes to nobody else.
  headers.set("referrer-policy", "same-origin");
  headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"
  );
  const page = html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>${title} · ${site.metaTitle}</title>
        <style>
          ${STYLE}
        </style>
      </head>
      <body>
        <main>${body}</main>
      </body>
    </html>`;
  return new Response(String(page), { status: init.status ?? 200, headers });
}

export function passwordPage(appName: string, wrong: boolean): Html {
  return html`<h1>Connect ${appName}</h1>
    <p>First, the album password, the same one you use to see the photos.</p>
    ${wrong ? html`<p class="alarm" role="alert">That password isn't correct.</p>` : ""}
    <form method="post">
      <input type="hidden" name="step" value="password" />
      <label for="password">Album password</label>
      <input id="password" type="password" name="password" autocomplete="current-password" required autofocus />
      <button class="go">Continue</button>
    </form>`;
}

export function namePage(appName: string, people: { id: string; name: string }[]): Html {
  return html`<h1>Who are you?</h1>
    <p>${appName} will use the album as you. Pick your own name.</p>
    ${people.length === 0
      ? html`<p class="dim">No names are on the list yet. Whoever runs the album adds them.</p>`
      : html`<form method="post">
          <input type="hidden" name="step" value="name" />
          ${people.map((person) => html`<button name="person" value="${person.id}">${person.name}</button>`)}
        </form>`}
    <p class="dim">Guests can look at the album, but can't connect an AI app.</p>`;
}

export function consentPage(input: {
  appName: string;
  appHost: string;
  onThisComputer: boolean;
  person: { id: string; name: string };
  mayAdd: boolean;
  handle: string;
}): Html {
  return html`<h1>Let ${input.appName} use the album?</h1>
    <p>You are <strong>${input.person.name}</strong>. ${input.appName} would be able to:</p>
    <ul>
      <li>see the photos, who added them and the comments</li>
      ${input.mayAdd ? html`<li>add photos and comments under your name, if you leave the box ticked</li>` : ""}
    </ul>
    <p>It can't change or remove anything. What it sees goes to the company that runs it.</p>
    ${input.onThisComputer
      ? html`<p class="alarm">
          This sends access to a program on this computer. Only go on if you just started this yourself.
        </p>`
      : html`<p class="dim">Access goes to ${input.appHost}. Only go on if you just started this yourself.</p>`}
    <form method="post">
      <input type="hidden" name="step" value="answer" />
      <input type="hidden" name="handle" value="${input.handle}" />
      <input type="hidden" name="person" value="${input.person.id}" />
      ${input.mayAdd
        ? html`<label class="tick">
            <input type="checkbox" name="add" value="yes" checked />
            <span>Let it add photos and comments as ${input.person.name}</span>
          </label>`
        : ""}
      <button class="go" name="answer" value="yes">Allow</button>
      <button class="no" name="answer" value="no" formnovalidate>Don't allow</button>
    </form>
    <form method="post">
      <input type="hidden" name="step" value="switch" />
      <button class="link">Not ${input.person.name}? Pick another name</button>
    </form>
    <p class="dim">You can disconnect it at any time from the album, under "Use with AI".</p>`;
}

export function messagePage(title: string, text: string): Html {
  return html`<h1>${title}</h1>
    <p>${text}</p>`;
}
