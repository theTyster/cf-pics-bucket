import { expect, test } from "@playwright/test";
import {
  addPhoto,
  addSlideshow,
  expectFullyOnScreen,
  expectNoSidewaysScroll,
  signIn,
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

test("the admin selects photos and removes them in one go", async ({ page }, testInfo) => {
  const name = uniqueName(testInfo, "Bea");
  await signIn(page, { admin: true, name });

  await addPhoto(page);
  const tile = page.getByRole("button", { name: `Photo from ${name}` });
  await expect(tile).toBeVisible({ timeout: 30_000 });

  await page.getByRole("button", { name: "Select", exact: true }).click();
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

  // A new deck takes the old deck's pictures down with it.
  await page.locator('input[type="file"][accept=".pptx"]').setInputFiles({
    name: "next-deck.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.concat([Buffer.from("PK\u0003\u0004", "latin1"), Buffer.alloc(32)]),
  });
  await expect(open).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Add slide pictures" })).toBeVisible();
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
