import { resolve } from "node:path";
import { chromium, expect, test, type BrowserContext } from "@playwright/test";

// v1.1 §5 AC: a fresh profile loads the unpacked extension and connects with no copy-paste;
// revoking that browser's token disconnects only it. Uses a localhost build:
//   HUB_ORIGIN=http://localhost:3000 EXT_OUT_DIR=.e2e-dist npx vite build   (in apps/extension)
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";
const extPath = resolve(__dirname, "../../../extension/.e2e-dist");
const EXT_ID = "pcfgdghoaonkbngfkonlgemmjcjonekn";

test.describe.configure({ mode: "serial" });
let ctx: BrowserContext;

test.beforeAll(async () => {
  ctx = await chromium.launchPersistentContext("", {
    channel: "chromium", // new headless supports extensions
    args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`],
  });
});
test.afterAll(async () => ctx?.close());

test("the unpacked extension has the fixed id in a fresh profile", async () => {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker");
  expect(new URL(sw.url()).host).toBe(EXT_ID);
});

test("connect: hub page → Allow → extension stores its own token", async () => {
  const page = await ctx.newPage();
  await page.goto("http://localhost:3000/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("textbox", { name: "Quick capture" })).toBeVisible({ timeout: 20_000 });

  await page.goto("http://localhost:3000/connect/extension");
  await expect(page.getByRole("heading", { name: /Allow this browser/ })).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Name for this browser").fill("E2E profile");
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("heading", { name: "Extension connected" })).toBeVisible({ timeout: 15_000 });

  // The extension now has a token: its popup offers Save, not Connect.
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${EXT_ID}/popup.html`);
  await expect(popup.locator("#save")).toHaveText("Save");

  // Connected apps lists this browser; revoking it disconnects only this token.
  const hub = await ctx.newPage();
  await hub.goto("http://localhost:3000/settings/security");
  const row = hub.getByRole("list", { name: "Connected apps" }).getByRole("listitem").filter({ hasText: "Extension · E2E profile" });
  await expect(row).toHaveCount(1, { timeout: 15_000 });
  await row.getByRole("button", { name: "Revoke" }).click();
  await expect(row).toHaveCount(0, { timeout: 15_000 }); // first DELETE compiles the route in dev
});
