import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from "@modelcontextprotocol/client";
import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import {
  ADMIN_PASSWORD,
  GUEST_PASSWORD,
  addPhoto,
  expectFullyOnScreen,
  expectNoSidewaysScroll,
  signIn,
  testPng,
  uniqueName,
} from "./helpers";

// AI apps, end to end: the official MCP client signs in the way Claude does
// (it registers, sends the person to the album, and trades their yes for a
// token) while a real browser does the person's part. Nothing here talks to
// Claude, Gemini, Grok or ChatGPT themselves.
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";
const GEMINI = "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-1-album";
const GROK = "https://grok.com/connectors-oauth-exchange-code/";
// Where ChatGPT's desktop app listens: its own computer, on any free port.
const CHATGPT_APP = "http://127.0.0.1:41653/callback";

// The deep checks don't depend on the screen, so two are enough for them.
const DEEP = ["iphone-15", "desktop"];

interface App {
  signInAddress: URL;
  accessToken: () => string;
  finish: (landed: URL) => Promise<Client>;
}

async function startConnecting(baseURL: string, callback: string): Promise<App> {
  let client: Awaited<ReturnType<OAuthClientProvider["clientInformation"]>>;
  let tokens: Awaited<ReturnType<OAuthClientProvider["tokens"]>>;
  let verifier = "";
  let signInAddress: URL | null = null;
  const provider: OAuthClientProvider = {
    redirectUrl: callback,
    clientMetadata: {
      client_name: "Whatever it likes",
      redirect_uris: [callback],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    clientInformation: () => client,
    saveClientInformation: (saved) => {
      client = saved;
    },
    tokens: () => tokens,
    saveTokens: (saved) => {
      tokens = saved;
    },
    redirectToAuthorization: (address) => {
      signInAddress = address;
    },
    saveCodeVerifier: (saved) => {
      verifier = saved;
    },
    codeVerifier: () => verifier,
  };
  const transport = () => new StreamableHTTPClientTransport(new URL("/mcp", baseURL), { authProvider: provider });
  const first = transport();
  await expect(new Client({ name: "e2e", version: "1.0.0" }).connect(first)).rejects.toThrow();
  if (!signInAddress) throw new Error("The album didn't ask the app to sign in");
  return {
    signInAddress,
    accessToken: () => tokens?.access_token ?? "",
    finish: async (landed) => {
      await first.finishAuth(landed.searchParams);
      const connected = new Client({ name: "e2e", version: "1.0.0" });
      await connected.connect(transport());
      return connected;
    },
  };
}

// The person's answer sends their browser on to the app's own address. The test
// stops it there and reads the address instead: these tests must never reach
// the real Claude, Google or Grok. (A route on that address would not do: Playwright
// doesn't offer redirects to routes.)
async function catchReturn(page: Page, callback: string): Promise<() => URL | null> {
  let landed: URL | null = null;

  // The question is tied to the browser it was shown in by a cookie marked
  // Secure. Safari's engine keeps such a cookie only over https, which the live
  // album has and this local server doesn't, so the test hands it back itself.
  const tied: Promise<string[]>[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname !== "/authorize") return;
    tied.push(
      response
        .headerValues("set-cookie")
        .then((all) => all.map((cookie) => cookie.split(";")[0]).filter((cookie) => cookie.startsWith("__Host-")))
        .catch(() => [])
    );
  });

  await page.route(/\/authorize\?/, async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.postData()?.includes("step=answer")) return route.continue();
    const kept = (await page.context().cookies(request.url())).map(({ name, value }) => `${name}=${value}`);
    const cookies = new Set([...kept, ...(await Promise.all(tied)).flat()]);
    const answer = await route.fetch({
      headers: { ...(await request.allHeaders()), cookie: [...cookies].join("; ") },
      maxRedirects: 0,
    });
    const location = answer.headers()["location"] ?? "";
    if (!location.startsWith(callback)) {
      return route.fulfill({ contentType: "text/html", body: `<p>Answered ${answer.status()}, to "${location}"</p>` });
    }
    landed = new URL(location);
    return route.fulfill({ contentType: "text/html", body: "<p>Back in the app</p>" });
  });
  return () => landed;
}

async function newPerson(request: APIRequestContext, name: string): Promise<string> {
  expect((await request.post("/api/login", { data: { password: ADMIN_PASSWORD } })).ok()).toBe(true);
  const { person } = (await (await request.post("/api/people", { data: { name } })).json()) as { person: { id: string } };
  return person.id;
}

async function snap(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await testInfo.attach(name, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
}

const words = (result: Awaited<ReturnType<Client["callTool"]>>): string =>
  (result.content as { type: string; text?: string }[]).map((part) => part.text ?? "").join("\n");

test("someone connects an AI app: password, name, yes", async ({ page, playwright, baseURL }, testInfo) => {
  const origin = baseURL ?? "";
  const name = uniqueName(testInfo, "Gus");
  const admin = await playwright.request.newContext({ baseURL });
  const personId = await newPerson(admin, name);

  const app = await startConnecting(origin, CLAUDE);
  const landed = await catchReturn(page, CLAUDE);

  // Every page they pass fits their screen.
  await page.goto(app.signInAddress.href);
  await expect(page.getByRole("heading", { name: "Connect Claude" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await snap(page, testInfo, "1-password");
  await page.getByLabel("Album password").fill("not-the-password");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toContainText("isn't correct");
  await page.getByLabel("Album password").fill(GUEST_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Who are you?" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await snap(page, testInfo, "2-name");
  await page.getByRole("button", { name, exact: true }).click();

  await expect(page.getByRole("heading", { name: "Let Claude use the album?" })).toBeVisible();
  await expect(page.getByText("claude.ai", { exact: false })).toBeVisible();
  await expect(page.getByText("Whatever it likes")).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  // Small screens scroll; every choice can still be brought fully into view.
  for (const control of [
    page.getByRole("checkbox"),
    page.getByRole("button", { name: "Allow", exact: true }),
    page.getByRole("button", { name: "Don't allow" }),
  ]) {
    await control.scrollIntoViewIfNeeded();
    await expectFullyOnScreen(page, control);
  }
  await snap(page, testInfo, "3-allow");
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.getByText("Back in the app")).toBeVisible();

  const back = landed();
  if (!back) throw new Error("The app never got its answer");
  const client = await app.finish(back);
  expect((await client.listTools()).tools.map((tool) => tool.name).sort()).toEqual([
    "add_comment",
    "add_photo",
    "album_summary",
    "find_photos",
    "see_photos",
  ]);

  // The page that lists it fits too, and ends it for good.
  await page.goto("/ai");
  await expect(page.getByRole("heading", { name: "Your connected apps" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByText("Works with every Claude plan").click();
  await expect(page.getByRole("link", { name: "Add the album to Claude" })).toHaveAttribute(
    "href",
    /^https:\/\/claude\.ai\/customize\/connectors\?modal=add-custom-connector&connectorName=.+&connectorUrl=https%3A%2F%2F.+%2Fmcp$/
  );
  await expectNoSidewaysScroll(page);
  await snap(page, testInfo, "4-guide-claude");
  await page.getByText("For adults in the US").click();
  await expectNoSidewaysScroll(page);
  await snap(page, testInfo, "5-guide-gemini");
  await page.getByText("With your own Grok account").click();
  await expect(page.getByRole("link", { name: "Open Grok" })).toHaveAttribute("href", "https://grok.com/connectors");
  await expectNoSidewaysScroll(page);
  await snap(page, testInfo, "6-guide-grok");
  await page.getByText("On a computer, with ChatGPT Plus or higher").click();
  await expect(page.getByText("germany-album").first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await snap(page, testInfo, "7-guide-chatgpt");

  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: `Disconnect Claude for ${name}` }).click();
  await expect(page.getByText("None yet.")).toBeVisible();
  await expect(client.callTool({ name: "album_summary", arguments: {} })).rejects.toThrow();

  expect((await admin.delete(`/api/people/${personId}`)).ok()).toBe(true);
  await admin.dispose();
});

test("the album says it can be used with an AI app", async ({ page }, testInfo) => {
  await signIn(page, { admin: true, name: uniqueName(testInfo, "Hal") });
  const link = page.getByRole("link", { name: "Use this album with Claude, Gemini or Grok" });
  await expect(link).toBeVisible();
  await expectNoSidewaysScroll(page);
  await link.click();
  await expect(page.getByRole("heading", { name: "Use the album with your AI app" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Everyone's connected apps" })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("a connected app looks and adds as that person, until the admin says no", async ({
  page,
  playwright,
  baseURL,
}, testInfo) => {
  test.skip(!DEEP.includes(testInfo.project.name), "doesn't depend on the screen");
  const origin = baseURL ?? "";
  const name = uniqueName(testInfo, "Ivy");
  await signIn(page, { admin: true, name });
  await addPhoto(page);
  await expect(page.getByRole("button", { name: `Photo from ${name}` })).toBeVisible({ timeout: 30_000 });

  // Already signed in to the album, so only the question is left.
  const app = await startConnecting(origin, GEMINI);
  const landed = await catchReturn(page, GEMINI);
  await page.goto(app.signInAddress.href);
  await expect(page.getByRole("heading", { name: "Let Gemini use the album?" })).toBeVisible();
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await expect(page.getByText("Back in the app")).toBeVisible();
  const client = await app.finish(landed() as URL);

  const found = JSON.parse(words(await client.callTool({ name: "find_photos", arguments: { added_by: name } }))) as {
    total: number;
    photos: { id: string }[];
  };
  expect(found.total).toBe(1);
  const id = found.photos[0].id;

  const seen = await client.callTool({ name: "see_photos", arguments: { ids: [id] } });
  expect((seen.content as { type: string }[]).map((part) => part.type)).toEqual(["text", "image"]);

  const said = await client.callTool({ name: "add_comment", arguments: { photo_id: id, comment: "By the big tree" } });
  expect(words(said)).toContain(name);
  const { comments } = (await (await page.request.get(`/api/photos/${id}/comments`)).json()) as {
    comments: { authorName: string; body: string }[];
  };
  expect(comments).toMatchObject([{ authorName: name, body: "By the big tree" }]);

  // A photo goes to an address that works once.
  const offer = words(await client.callTool({ name: "add_photo", arguments: { comment: "From the app" } }));
  const address = /http\S+\/ai-upload\/\w+/.exec(offer)?.[0] ?? "";
  const sender = await playwright.request.newContext();
  const send = () =>
    sender.post(address, {
      multipart: {
        original: { name: "photo.png", mimeType: "image/png", buffer: testPng() },
        thumb: { name: "thumb.png", mimeType: "image/png", buffer: testPng() },
        width: "96",
        height: "72",
      },
    });
  const sent = await send();
  expect(sent.ok(), await sent.text()).toBe(true);
  expect(await sent.json()).toMatchObject({ ok: true, commentAdded: true });
  expect((await send()).status()).toBe(403);
  await sender.dispose();

  // The admin unticks the name: the app is out with its very next request.
  await page.goto("/ai");
  await page.getByRole("checkbox", { name }).click();
  await expect(page.getByRole("checkbox", { name })).not.toBeChecked();
  await expect(client.callTool({ name: "album_summary", arguments: {} })).rejects.toThrow();
  const refused = await fetch(new URL("/mcp", origin), {
    method: "POST",
    headers: { authorization: `Bearer ${app.accessToken()}`, "content-type": "application/json" },
    body: "{}",
  });
  expect(refused.status).toBe(401);
});

for (const { app: title, callback, heading, warning } of [
  { app: "Grok", callback: GROK, heading: "Let Grok use the album?", warning: "Access goes to grok.com" },
  // It says its own name, which the album can't check, so the page warns.
  {
    app: "ChatGPT's desktop app",
    callback: CHATGPT_APP,
    heading: "Let Whatever it likes use the album?",
    warning: "a program on this computer",
  },
]) {
  test(`${title} can be connected too`, async ({ page, baseURL }, testInfo) => {
    test.skip(!DEEP.includes(testInfo.project.name), "doesn't depend on the screen");
    await signIn(page, { admin: true, name: uniqueName(testInfo, "Kit") });
    const app = await startConnecting(baseURL ?? "", callback);
    const landed = await catchReturn(page, callback);
    await page.goto(app.signInAddress.href);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(warning)).toBeVisible();
    await page.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(page.getByText("Back in the app")).toBeVisible();
    const client = await app.finish(landed() as URL);
    expect(words(await client.callTool({ name: "album_summary", arguments: {} }))).not.toBe("");
  });
}

test("strangers get nothing", async ({ page, playwright, baseURL }, testInfo) => {
  test.skip(!DEEP.includes(testInfo.project.name), "doesn't depend on the screen");
  const stranger = await playwright.request.newContext({ baseURL });

  const noToken = await stranger.post("/mcp", { data: {} });
  expect(noToken.status()).toBe(401);
  expect(noToken.headers()["www-authenticate"]).toContain("/.well-known/oauth-protected-resource/mcp");
  expect((await stranger.get("/.well-known/oauth-authorization-server")).ok()).toBe(true);
  expect((await stranger.get("/api/ai/connections")).status()).toBe(401);
  expect((await stranger.post("/ai-upload/made-up", { multipart: { a: "b" } })).status()).toBe(403);

  // An app that would send access somewhere the album doesn't know.
  const register = (address: string) =>
    stranger.post("/oauth/register", {
      data: { client_name: "Claude", redirect_uris: [address], token_endpoint_auth_method: "none" },
    });
  expect((await register("https://claude.ai.example.com/api/mcp/auth_callback")).status()).toBe(400);
  expect((await register("https://oauth-redirect.googleusercontent.com/r/someone-else")).status()).toBe(400);
  // Grok's two addresses count only exactly as it publishes them.
  expect((await register(`${GROK}more`)).status()).toBe(400);
  expect((await register(`${GROK}?to=elsewhere`)).status()).toBe(400);
  expect((await register("https://grok.com/connectors/oauth/callback")).status()).toBe(400);
  expect((await register("https://grok.com.example.com/connectors-oauth-exchange-code/")).status()).toBe(400);
  expect((await register("https://console.x.ai/connectors-oauth-exchange-code/")).status()).toBe(201);
  await stranger.dispose();

  // "Don't allow" sends the app away with nothing.
  await signIn(page, { admin: true, name: uniqueName(testInfo, "Jo") });
  const app = await startConnecting(baseURL ?? "", CLAUDE);
  const landed = await catchReturn(page, CLAUDE);
  await page.goto(app.signInAddress.href);
  await page.getByRole("button", { name: "Don't allow" }).click();
  await expect(page.getByText("Back in the app")).toBeVisible();
  expect(landed()?.searchParams.get("error")).toBe("access_denied");
  expect(landed()?.searchParams.get("code")).toBeNull();
});
