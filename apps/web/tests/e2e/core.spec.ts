import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Requires: emulators running, NEXT_PUBLIC_USE_EMULATORS=1, AI_MOCK=1, and the owner seeded with
// `node scripts/seed-emulator.mjs $E2E_EMAIL` (password from EMULATOR_PASSWORD or the script default).
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";

async function signIn(page: Page) {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("textbox", { name: "Quick capture" })).toBeVisible({ timeout: 20_000 });
}

test("health endpoint", async ({ request }) => {
  const res = await request.get("/api/health");
  expect((await res.json()).ok).toBe(true);
});

test("quick add → inbox triage with keyboard", async ({ page }) => {
  await signIn(page);
  const box = page.getByRole("textbox", { name: "Quick capture" });
  const stamp = Date.now();
  await box.fill(`Remember e2e note ${stamp} #e2e`);
  await box.press("Enter");
  await expect(page.getByText("Note saved to Inbox").first()).toBeVisible();
  await box.fill("todo: e2e task tomorrow !1");
  await box.press("Enter");
  await expect(page.getByText("Task saved").first()).toBeVisible();
  // In-app navigation: a full reload could drop a not-yet-sent write (memory cache in test browsers).
  const nav = test.info().project.name === "mobile" ? page.getByRole("navigation", { name: "Mobile" }) : page.getByRole("navigation", { name: "Main" });
  await nav.locator('a[href="/inbox"]').click();
  await expect(page.getByText(/to triage/).first()).toBeVisible({ timeout: 20_000 }); // dev may compile first
  if (test.info().project.name === "mobile") {
    // Mobile inbox is a one-at-a-time card stack: the active item's title is an editable field.
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(/Remember e2e note/);
  } else {
    await expect(page.getByText(`Remember e2e note ${stamp}`).first()).toBeVisible();
  }
  // Right after a client-side navigation the shortcut can land before the page settles; retry briefly.
  await expect(async () => {
    await page.keyboard.press("k");
    await expect(page.getByText("Item kept").or(page.getByText("Accepted and kept")).first()).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 10_000 });
  await page.goto("/tasks");
  await expect(page.getByText("e2e task").first()).toBeVisible();
});

test("accounts secret guard blocks passwords", async ({ page }) => {
  await signIn(page);
  await page.goto("/accounts?new=1");
  await page.getByLabel("Service").fill("Vercel");
  await page.getByLabel("Notes").fill("password: abc123");
  await expect(page.getByRole("alert")).toContainText("looks like a secret");
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
});

for (const path of ["/", "/inbox", "/library", "/tasks", "/projects", "/accounts", "/settings/general"]) {
  test(`a11y: ${path}`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    // Firestore keeps a live channel open, so "networkidle" never settles; wait for the page body.
    await expect(page.locator("main").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[aria-busy='true']")).toHaveCount(0, { timeout: 10_000 });
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ") + " " + (n.any[0]?.message ?? "")).join(" | ")}`)).toEqual([]);
  });
}

test("warm load renders from cache without waiting for /api/me (§8.1)", async ({ page }) => {
  await signIn(page);
  // Second load: /api/me is held until the end of the test; the shell and data must still appear.
  // (Prod target is < 1.5 s; 10 s leaves room for the dev server compiling under parallel load.)
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/me", async (route) => {
    await held;
    await route.continue();
  });
  const started = Date.now();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Quick capture" })).toBeVisible({ timeout: 10_000 });
  expect(Date.now() - started).toBeLessThan(10_000);
  release();
});

test("background owner check failure signs out", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/me", (route) =>
    route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "FORBIDDEN", message: "Not the owner" } }) }),
  );
  await page.reload();
  await expect(page).toHaveURL(/\/signin/, { timeout: 15_000 });
  await expect(page.getByText("belongs to someone else")).toBeVisible();
});
