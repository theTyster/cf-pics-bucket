import { readFileSync } from "node:fs";
import { expect, request, test } from "@playwright/test";
import {
  HEAVY_PHOTO,
  addHeavyPhoto,
  addHeavyPhotoWithoutDisplayCopy,
  addPerson,
  addPhoto,
  addSlideshow,
  closeUpPicture,
  expectFullyOnScreen,
  expectNoSidewaysScroll,
  scrollBelowHeader,
  shownPicture,
  signIn,
  storePhotosAs,
  uniqueName,
} from "./helpers";

// Removing things asks "are you sure?" with a browser dialog; the tests are.
test.beforeEach(async ({ page }) => {
  page.on("dialog", (dialog) => void dialog.accept());
});

test("the sign-in screen fits and turns away a wrong password", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open the album" })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByPlaceholder("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Open the album" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "isn't correct" })).toBeVisible();
  await expectFullyOnScreen(page, page.getByRole("button", { name: "Open the album" }));
});

test("someone picks their name, adds a photo, comments, edits and picks it for the slideshow", async ({
  page,
}, testInfo) => {
  const name = uniqueName(testInfo, "Ada");
  await signIn(page, { admin: true, name });

  // The header says who is signed in, and nothing spills off the side.
  await expect(page.getByRole("button", { name: `Signed in as ${name}. Switch` })).toBeVisible();
  await expect(page.getByText(`Adding as ${name}`)).toBeVisible();
  await expectNoSidewaysScroll(page);

  await addPhoto(page);
  const tile = page.getByRole("button", { name: `Photo from ${name}` });
  await expect(tile).toBeVisible({ timeout: 30_000 });
  await expectNoSidewaysScroll(page);

  // The viewer: its controls and the comment box are all on screen at once.
  await tile.click();
  await expectFullyOnScreen(page, page.getByRole("button", { name: "Close photo" }));
  await expectFullyOnScreen(page, page.getByRole("link", { name: "Download photo" }));
  const commentBox = page.locator("form").getByRole("textbox", { name: "Your comment" });
  await expectFullyOnScreen(page, commentBox);
  await expectFullyOnScreen(page, page.getByRole("button", { name: "Post comment" }));

  await commentBox.fill("At the castle gate");
  await page.getByRole("button", { name: "Post comment" }).click();
  const comment = page.getByRole("listitem").filter({ hasText: "At the castle gate" });
  await expect(comment).toBeVisible();
  await expect(comment).toContainText(name);
  await expect(commentBox).toHaveValue("");

  // Your own comment can be reworded.
  await comment.getByRole("button", { name: "Edit" }).click();
  const editing = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Save" }) });
  await editing.getByRole("textbox").fill("At the castle gate, before lunch");
  await editing.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("At the castle gate, before lunch")).toBeVisible();

  // Picking for the slideshow explains itself once, with a way to stop the note.
  await page.getByRole("button", { name: /Add to slideshow/ }).click();
  const note = page.getByRole("dialog");
  await expect(note).toContainText("twice a day");
  await expectFullyOnScreen(page, note.getByRole("button", { name: "Got it" }));
  await note.getByLabel("Don't remind me again").check();
  await note.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByRole("button", { name: /In your slideshow picks/ })).toBeVisible();

  // A tap on the photo opens it full screen for zooming; Done comes back.
  await page.locator(".yarl__slide_current .yarl__slide_image").first().click();
  const done = page.getByRole("button", { name: "Done", exact: true });
  await expectFullyOnScreen(page, done);
  await done.click();
  await expect(done).toBeHidden();

  await page.getByRole("button", { name: "Close photo" }).click();
  await expect(page.getByRole("button", { name: "Close photo" })).toBeHidden();
  await expectNoSidewaysScroll(page);
});

test("a heavy photo opens from its display copy, and the original waits for a zoom", async ({
  page,
}, testInfo) => {
  const name = uniqueName(testInfo, "Eve");
  await signIn(page, { admin: true, name });

  // Every request for an original. Photos other tests left in the album are
  // small enough to be shown as they are, so theirs are in here too.
  const originals: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/file?v=full")) originals.push(request.url());
  });

  await addHeavyPhoto(page);
  const tile = page.getByRole("button", { name: `Photo from ${name}` });
  await expect(tile).toBeVisible({ timeout: 30_000 });

  // The viewer shows the small copy: 1600 pixels on the long side.
  await tile.click();
  const picture = shownPicture(page);
  await expect(picture).toHaveAttribute("src", /\/file\?v=view$/, { timeout: 30_000 });
  await expect(picture).toHaveJSProperty("naturalWidth", 1600);
  const id = /\/api\/photos\/([^/]+)\/file/.exec((await picture.getAttribute("src")) ?? "")?.[1];
  expect(id, "the picture's address names the photo").toBeTruthy();
  const itsOriginal = () => originals.filter((url) => url.includes(`/api/photos/${id}/`));

  // Opening it full screen still shows the small copy...
  await picture.click();
  const done = page.getByRole("button", { name: "Done", exact: true });
  await expect(done).toBeVisible();
  await expect(closeUpPicture(page)).toHaveAttribute("src", /\/file\?v=view$/);
  expect(itsOriginal(), "nothing has asked for the original yet").toEqual([]);

  // ...and zooming in is what brings the original. It is held back a moment
  // here, the way a phone connection would, to see the mark that says a
  // sharper picture is on its way.
  await page.route(/\/file\?v=full$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const loading = page.getByRole("status", { name: "Loading photo" });
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expectFullyOnScreen(page, loading);
  await expect(closeUpPicture(page)).toHaveAttribute("src", /\/file\?v=full$/, { timeout: 30_000 });
  await expect(closeUpPicture(page)).toHaveJSProperty("naturalWidth", HEAVY_PHOTO.width);
  await expect(loading).toHaveCount(0);

  await done.click();
  await expect(done).toBeHidden();
  // A photo this size is not left behind for the tests that follow.
  expect((await page.request.delete(`/api/photos/${id}`)).ok()).toBe(true);
});

test("a photo stored without a display copy gets one the first time it is opened", async ({
  page,
}, testInfo) => {
  const name = uniqueName(testInfo, "Fay");
  await signIn(page, { admin: true, name });
  const id = await addHeavyPhotoWithoutDisplayCopy(page);
  await page.reload();

  const tile = page.getByRole("button", { name: `Photo from ${name}` });
  await expect(tile).toBeVisible({ timeout: 30_000 });

  // The first visit has only the original to show, and hands a copy back.
  const copyStored = page.waitForResponse(
    (response) => response.url().endsWith(`/api/photos/${id}/view`) && response.request().method() === "PUT",
    { timeout: 45_000 }
  );
  await tile.click();
  await expect(shownPicture(page)).toHaveAttribute("src", /\/file\?v=full$/, { timeout: 30_000 });
  expect((await copyStored).ok(), "the display copy was stored").toBe(true);

  // The next visit gets the copy.
  await page.reload();
  await tile.click();
  await expect(shownPicture(page)).toHaveAttribute("src", /\/file\?v=view$/, { timeout: 30_000 });
  await expect(shownPicture(page)).toHaveJSProperty("naturalWidth", 1600);

  expect((await page.request.delete(`/api/photos/${id}`)).ok()).toBe(true);
});

test("the admin selects photos and removes them in one go", async ({ page }, testInfo) => {
  const name = uniqueName(testInfo, "Bea");
  await signIn(page, { admin: true, name });

  await addPhoto(page);
  const tile = page.getByRole("button", { name: `Photo from ${name}` });
  await expect(tile).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await scrollBelowHeader(tile);
  await tile.click();

  // Cancel, Remove and Save all fit on the bar, on every screen.
  const remove = page.getByRole("button", { name: "Remove 1" });
  await expectFullyOnScreen(page, remove);
  await expectFullyOnScreen(page, page.getByRole("button", { name: "Save 1" }));
  await expectFullyOnScreen(page, page.getByRole("button", { name: "Cancel" }));
  await expect(page.getByText("1 selected")).toBeVisible();
  await expectNoSidewaysScroll(page);

  await remove.click();
  await expect(tile).toHaveCount(0);
});

test("the album can show one person's photos at a time", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const many = uniqueName(testInfo, "Gus");
  const few = uniqueName(testInfo, "Hal");
  await signIn(page, { admin: true, name: many });
  const manyId = await page.evaluate(async (name) => {
    const { people } = (await (await fetch("/api/session")).json()) as { people: { id: string; name: string }[] };
    return people.find((person) => person.name === name)?.id ?? "";
  }, many);
  const fewId = await addPerson(page, few);

  // One photo without a name and one from the second person, then a whole page
  // and a bit from the first, which pushes the others off the first page.
  const [unnamed] = await storePhotosAs(page, null, 1);
  const [buried] = await storePhotosAs(page, fewId, 1);
  const pile = await storePhotosAs(page, manyId, 31);
  await page.reload();

  const addedBy = page.getByLabel("Added by");
  const tile = (id: string) => page.locator(`img[src="/api/photos/${id}/file?v=thumb"]`);
  const fromMany = page.getByRole("button", { name: `Photo from ${many}` });
  const fromFew = page.getByRole("button", { name: `Photo from ${few}` });
  const allTiles = page.getByRole("button", { name: /^(Photo from|Video from|Trip photo|Trip video)/ });

  await expect(addedBy).toBeVisible({ timeout: 15_000 });
  await expect(addedBy.locator("option:checked")).toHaveText(/^Everyone \(\d+\)$/);
  await expect(fromMany).toHaveCount(30);
  await expect(tile(buried)).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Her one photo was not loaded yet; choosing her name still finds it.
  await addedBy.selectOption({ label: `${few} (1)` });
  await expect(tile(buried)).toBeVisible();
  await expect(allTiles).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  await testInfo.attach("one-person", { body: await page.screenshot(), contentType: "image/png" });

  // The viewer stays within the filter: one photo, nothing to move on to.
  await fromFew.click();
  await expect(page.getByText(`Shared by ${few}`)).toBeVisible();
  await expect(page.locator(".yarl__slide_current .yarl__slide_image").first()).toHaveAttribute(
    "src",
    new RegExp(`/api/photos/${buried}/`)
  );
  await page.getByRole("button", { name: "Close photo" }).click();

  // "Load more" goes on with the same person.
  await addedBy.selectOption({ label: `${many} (31)` });
  await expect(fromMany).toHaveCount(30);
  await expect(allTiles).toHaveCount(30);
  await page.getByRole("button", { name: "Load more photos" }).click();
  await expect(fromMany).toHaveCount(31);
  await expect(allTiles).toHaveCount(31);

  // Ticking photos holds the filter still, so nothing ticked leaves the screen.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(addedBy).toBeDisabled();
  await page.getByRole("button", { name: "Select all" }).click();
  await expect(page.getByText("31 selected")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(addedBy).toBeEnabled();

  // What was added without a name has a place of its own.
  await addedBy.selectOption(await addedBy.getByRole("option", { name: /^No name given/ }).getAttribute("value"));
  await expect(tile(unnamed)).toBeVisible();
  await expect(fromMany).toHaveCount(0);

  // Adding a photo while looking at someone else's says where it went.
  await addedBy.selectOption({ label: `${few} (1)` });
  await expect(tile(buried)).toBeVisible();
  await addPhoto(page);
  const note = page.getByRole("status").filter({ hasText: "1 new item was added under another name" });
  await expect(note).toBeVisible({ timeout: 30_000 });
  await expect(allTiles).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  await testInfo.attach("added-out-of-sight", { body: await page.screenshot(), contentType: "image/png" });
  await note.getByRole("button", { name: "Show everyone" }).click();
  await expect(note).toHaveCount(0);
  await expect(addedBy.locator("option:checked")).toHaveText(/^Everyone/);
  await expect(fromMany.first()).toBeVisible();
  await testInfo.attach("everyone", { body: await page.screenshot(), contentType: "image/png" });

  // Removing someone's last photo leaves their name chosen and says so.
  await addedBy.selectOption({ label: `${few} (1)` });
  await fromFew.click();
  await page.getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByText(`Nothing here from ${few} any more.`)).toBeVisible();

  // This many photos are not left behind for the tests that follow.
  for (const id of [unnamed, ...pile]) expect((await page.request.delete(`/api/photos/${id}`)).ok()).toBe(true);
});

test("a slow answer for one name never shows up under another", async ({ page }, testInfo) => {
  const slow = uniqueName(testInfo, "Ivy");
  const quick = uniqueName(testInfo, "Jon");
  await signIn(page, { admin: true });
  const [slowPhoto] = await storePhotosAs(page, await addPerson(page, slow), 1);
  const [quickPhoto] = await storePhotosAs(page, await addPerson(page, quick), 1);
  await page.reload();

  let answered = false;
  await page.route(
    (url) => url.pathname === "/api/photos" && url.searchParams.get("by") === slow,
    async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.continue();
    }
  );
  page.on("requestfinished", (finished) => {
    if (new URL(finished.url()).searchParams.get("by") === slow) answered = true;
  });

  const addedBy = page.getByLabel("Added by");
  await addedBy.selectOption({ label: `${slow} (1)` });
  await expect(page.getByText("Loading photos…")).toBeVisible();
  await addedBy.selectOption({ label: `${quick} (1)` });
  await expect(page.getByRole("button", { name: `Photo from ${quick}` })).toBeVisible();
  await expect.poll(() => answered, { timeout: 15_000 }).toBe(true);
  await expect(page.getByRole("button", { name: `Photo from ${quick}` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Photo from ${slow}` })).toHaveCount(0);

  // And when the photos don't load, the album says that, not "nothing here".
  await page.route(
    (url) => url.pathname === "/api/photos" && url.searchParams.get("by") === null,
    (route) => route.abort(),
    { times: 1 }
  );
  await addedBy.selectOption("everyone");
  await expect(page.getByText("The album didn't load.")).toBeVisible();
  await expect(page.getByText(/^Nothing here/)).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("button", { name: `Photo from ${slow}` })).toBeVisible();

  for (const id of [slowPhoto, quickPhoto]) {
    expect((await page.request.delete(`/api/photos/${id}`)).ok()).toBe(true);
  }
});

test("the slideshow shows its title slide and can be looked through on the album", async ({
  page,
}, testInfo) => {
  await signIn(page, { admin: true, name: uniqueName(testInfo, "Dee") });
  await addSlideshow(page, 3);

  // The title slide sits on the album as a picture, inside the screen.
  const open = page.getByRole("button", { name: "Look through the slideshow, 3 slides" });
  await expect(open).toBeVisible({ timeout: 30_000 });
  await expect(open.locator("img")).toHaveJSProperty("complete", true);
  expect(await open.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expectNoSidewaysScroll(page);

  // A tap opens the slides full screen; Done comes back to the album.
  await open.click();
  await expect(page.getByRole("img", { name: /slide 1 of 3/ })).toBeVisible();
  const done = page.getByRole("button", { name: "Done", exact: true });
  await expectFullyOnScreen(page, done);
  await done.click();
  await expect(done).toBeHidden();
  await expectNoSidewaysScroll(page);

  // Download hands over the deck itself. A phone's download leaves the sign-in
  // cookie behind, so the link has to work without it; it used to save the
  // 25 bytes of a "Not signed in" answer under the deck's name.
  const link = page.getByRole("link", { name: "Download", exact: true });
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  const saved = readFileSync(await download.path());
  expect(saved.subarray(0, 2).toString("latin1")).toBe("PK");
  expect(saved.length).toBe(68);

  const address = new URL((await link.getAttribute("href")) ?? "", page.url()).toString();
  const noCookies = await request.newContext();
  const bare = await noCookies.get(address);
  expect(bare.status()).toBe(200);
  expect((await bare.body()).length).toBe(68);
  // Without the signed link, a browser is sent back to the album to sign in.
  const unsigned = await noCookies.get(address.split("?")[0], {
    headers: { accept: "text/html" },
    maxRedirects: 0,
  });
  expect(unsigned.status()).toBe(303);
  // And a made-up token opens nothing.
  const forged = await noCookies.get(`${address.split("?")[0]}?token=9999999999.nope`, { maxRedirects: 0 });
  expect(forged.status()).toBe(401);
  await noCookies.dispose();

  // A new deck takes the old deck's pictures down with it.
  await page.locator('input[type="file"][accept=".pptx"]').setInputFiles({
    name: "next-deck.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.concat([Buffer.from("PK\u0003\u0004", "latin1"), Buffer.alloc(32)]),
  });
  await expect(open).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Add slide pictures" })).toBeVisible();
});

test("every slide of a longer slideshow can be tapped through, even while the album changes", async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const name = uniqueName(testInfo, "Eli");
  await signIn(page, { admin: true, name });
  const total = 12;
  await addSlideshow(page, total);

  const open = page.getByRole("button", { name: `Look through the slideshow, ${total} slides` });
  await expect(open).toBeVisible({ timeout: 60_000 });
  await open.click();

  const current = page.locator(".yarl__slide_current img");
  const next = page.getByRole("button", { name: "Next", exact: true });
  const shows = async (n: number) => {
    await expect(current).toHaveAttribute("alt", new RegExp(`slide ${n} of ${total}$`));
    await expect(current).toHaveJSProperty("complete", true);
    expect(await current.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  };

  await shows(1);
  for (let n = 2; n <= 6; n++) {
    await next.click();
    await shows(n);
  }

  // A photo arriving redraws the album underneath. The viewer stays put: it
  // used to jump back to the first slide here.
  await addPhoto(page);
  // (While the viewer is open the album is hidden from screen readers, so the
  // new tile is found by its picture, not by its role.)
  await expect(page.locator(`img[alt="Photo from ${name}"]`)).toBeAttached({ timeout: 30_000 });
  await shows(6);

  for (let n = 7; n <= total; n++) {
    await next.click();
    await shows(n);
  }

  const done = page.getByRole("button", { name: "Done", exact: true });
  await expectFullyOnScreen(page, done);
  await done.click();
  await expect(done).toBeHidden();

  // Leave the album as it was found: a deck with no slide pictures (the strip's
  // picture would push the next test's tiles down the page).
  await page.locator('input[type="file"][accept=".pptx"]').setInputFiles({
    name: "next-deck.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.concat([Buffer.from("PK\u0003\u0004", "latin1"), Buffer.alloc(32)]),
  });
  await expect(open).toHaveCount(0, { timeout: 30_000 });
});

test("a guest gets no admin controls", async ({ page }, testInfo) => {
  // A name on the list, so the guest is asked who they are.
  await signIn(page, { admin: true, name: uniqueName(testInfo, "Cy") });
  await page.context().clearCookies();

  await signIn(page, { admin: false });
  await expect(page.getByRole("button", { name: "Signed in as Guest. Switch" })).toBeVisible();

  // The names list has no way to add or remove names for a guest.
  await page.getByRole("button", { name: "Signed in as Guest. Switch" }).click();
  await expect(page.getByRole("heading", { name: "Who are you?" })).toBeVisible();
  await expect(page.locator("#new-person")).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Back to the album" }).click();

  // Selecting offers Save, never Remove.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Save/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
});
