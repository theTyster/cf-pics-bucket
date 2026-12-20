import { deflateSync } from "node:zlib";
import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";

export const GUEST_PASSWORD = "e2e-guest";
export const ADMIN_PASSWORD = "e2e-admin";

/** A name no other test run has used, short enough for the names list. */
export function uniqueName(testInfo: TestInfo, prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
  return `${prefix} ${testInfo.project.name} ${stamp}`.slice(0, 40);
}

// A real PNG, built here so the repository holds no photo: a plain coloured
// rectangle, big enough for the album to draw a thumbnail from.
export function testPng(width = 96, height = 72): Buffer {
  const crcTable = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  const crc = (data: Buffer) => {
    let c = -1;
    for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0).map((_, i) => [200, 150, 60][i % 3])]);
  const pixels = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Past the password and the "Who are you?" screen, into the album. */
export async function signIn(page: Page, options: { admin: boolean; name?: string }): Promise<void> {
  await page.goto("/");
  await page.getByPlaceholder("Password").fill(options.admin ? ADMIN_PASSWORD : GUEST_PASSWORD);
  await page.getByRole("button", { name: "Open the album" }).click();

  const who = page.getByRole("heading", { name: "Who are you?" });
  const album = page.getByRole("button", { name: "Select", exact: true });
  await expect(who.or(album)).toBeVisible({ timeout: 15_000 });

  if (await who.isVisible()) {
    if (options.name) {
      if (options.admin) {
        await page.locator("#new-person").fill(options.name);
        await page.getByRole("button", { name: "Add", exact: true }).click();
      }
      await page.getByRole("button", { name: options.name, exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Guest", exact: true }).click();
    }
  }
  await expect(album).toBeVisible({ timeout: 15_000 });
}

export async function addPhoto(page: Page): Promise<void> {
  await page
    .locator('input[type="file"][accept="image/*"]:not([data-testid="slide-pictures"])')
    .setInputFiles({ name: "test-photo.png", mimeType: "image/png", buffer: testPng() });
}

/** As the admin: put a stand-in deck on the album, then pictures of its slides. */
export async function addSlideshow(page: Page, slideCount: number): Promise<void> {
  // The album only checks that a deck is a zip archive, so two bytes of zip
  // header and some padding stand in for a real one.
  const stored = page.waitForResponse(
    (response) => response.url().endsWith("/api/slideshow/file") && response.request().method() === "PUT"
  );
  await page.locator('input[type="file"][accept=".pptx"]').setInputFiles({
    name: "test-deck.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.concat([Buffer.from("PK\u0003\u0004", "latin1"), Buffer.alloc(64)]),
  });
  await stored;
  await expect(page.getByRole("button", { name: "Add slide pictures" })).toBeVisible({ timeout: 30_000 });
  // Handed over out of order on purpose: the number in the name decides.
  const pictures = Array.from({ length: slideCount }, (_, i) => ({
    name: `slide-${String(slideCount - i).padStart(2, "0")}.png`,
    mimeType: "image/png",
    buffer: testPng(160, 90),
  }));
  await page.locator('[data-testid="slide-pictures"]').setInputFiles(pictures);
}

/** The page never scrolls sideways: nothing is wider than the screen. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow, "the page is wider than the screen").toBeLessThanOrEqual(1);
}

/** The whole element is on screen, not cut off by an edge. */
export async function expectFullyOnScreen(page: Page, locator: Locator): Promise<void> {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  const size = page.viewportSize();
  expect(box, "the element has no box").not.toBeNull();
  if (!box || !size) return;
  expect(box.x, "cut off on the left").toBeGreaterThanOrEqual(-1);
  expect(box.y, "cut off at the top").toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, "cut off on the right").toBeLessThanOrEqual(size.width + 1);
  expect(box.y + box.height, "cut off at the bottom").toBeLessThanOrEqual(size.height + 1);
}
