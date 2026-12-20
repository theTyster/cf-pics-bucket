import { defineConfig, devices } from "@playwright/test";

// End-to-end tests: the real album (static pages, Pages Functions, a local D1
// database and R2 bucket) served by `wrangler pages dev`, driven through a
// range of screens, because the people using it are on all kinds of phones.
//
// The passwords in `npm run e2e:serve` exist only for this local server.
const baseURL = "http://127.0.0.1:8788";

export default defineConfig({
  testDir: "e2e",
  // Every screen shares one local database, so the tests take turns.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run e2e:serve",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  projects: [
    // The narrowest screen still in pockets: anything that fits here fits.
    {
      name: "small-phone-320",
      use: { ...devices["Pixel 7"], viewport: { width: 320, height: 568 } },
    },
    { name: "iphone-se", use: { ...devices["iPhone SE"] } },
    { name: "iphone-15", use: { ...devices["iPhone 15"] } },
    { name: "iphone-15-pro-max", use: { ...devices["iPhone 15 Pro Max"] } },
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    { name: "galaxy-s9-plus", use: { ...devices["Galaxy S9+"] } },
    { name: "ipad-mini", use: { ...devices["iPad Mini"] } },
    { name: "phone-landscape", use: { ...devices["iPhone 15 landscape"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
});
