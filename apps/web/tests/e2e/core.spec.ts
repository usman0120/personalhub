import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Requires: emulators running, NEXT_PUBLIC_USE_EMULATORS=1, AI_MOCK=1, and the owner seeded with
// `node scripts/seed-emulator.mjs $E2E_EMAIL` (password from EMULATOR_PASSWORD or the script default).
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";

async function signIn(page: Page) {
  await page.goto("/signin");
  // Click only after hydration: on a cold dev server an early click submits the plain HTML form.
  await page.waitForLoadState("networkidle").catch(() => {});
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

const A11Y_PATHS = ["/", "/inbox", "/library", "/tasks", "/projects", "/accounts", "/opportunities", "/review", "/trash", "/import", "/settings/general", "/help", "/help/capture"];
// §8.4: the main screens are also checked in the dark theme (muted text contrast ≥ 4.5:1).
for (const [path, dark] of [...A11Y_PATHS.map((p) => [p, false] as const), ...["/", "/library", "/settings/general"].map((p) => [p, true] as const)]) {
  test(`a11y: ${path}${dark ? " (dark)" : ""}`, async ({ page }) => {
    if (dark) await page.emulateMedia({ colorScheme: "dark" });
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

test("keyboard: ? opens the shortcuts sheet and G then L goes to the Library (§8.4)", async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "keyboard shortcuts are a desktop feature");
  await signIn(page);
  await page.locator("main").click({ position: { x: 5, y: 5 } }); // focus out of Quick capture
  await page.keyboard.press("Shift+?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Go to Opportunities")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.keyboard.press("g");
  await page.keyboard.press("l");
  await expect(page).toHaveURL(/\/library$/);
  await page.keyboard.press("g");
  await page.keyboard.press("t");
  await expect(page).toHaveURL(/\/tasks$/);
});

test("library: search operators, Has files filter and shift-click range selection (§8.4)", async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "range selection uses a mouse");
  await signIn(page);
  const tag = `ops${Date.now() % 1_000_000}`;
  const box = page.getByRole("textbox", { name: "Quick capture" });
  for (const n of [1, 2, 3, 4]) {
    await box.fill(`Operator test ${n} #${tag}`);
    await box.press("Enter");
    await expect(page.getByText("Note saved to Inbox").first()).toBeVisible();
  }
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/library"]').click();
  const search = page.getByRole("textbox", { name: "Search library" });
  await search.fill(`tag:${tag} kind:note`);
  const main = page.getByRole("main");
  await expect(main.getByText(/^Operator test \d/)).toHaveCount(4, { timeout: 15_000 });
  await search.fill(`tag:${tag} -tag:nothing has:files`);
  await expect(main.getByText(/^Operator test \d/)).toHaveCount(0);
  await search.fill(`tag:${tag}`);
  await expect(main.getByText(/^Operator test \d/)).toHaveCount(4);
  // Newest first: select row 1, shift-click row 3 → 3 selected.
  const boxes = main.getByRole("checkbox", { name: /^Select Operator test/ });
  await boxes.nth(0).locator("..").click();
  await boxes.nth(2).locator("..").click({ modifiers: ["Shift"] });
  await expect(page.getByText("3 selected")).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
});

test("Help center: topics, search, aliases, generated shortcuts and Ctrl+K entries (§7)", async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "Ctrl+K and the topic sidebar are desktop UI");
  await signIn(page);
  await page.getByRole("link", { name: "Help" }).first().click();
  await expect(page.getByRole("heading", { name: "Topics" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("navigation", { name: "Help topics" }).getByRole("link")).toHaveCount(18);

  await page.getByRole("textbox", { name: "Search help" }).fill("recovery codes");
  const results = page.getByRole("region", { name: "Help search results" });
  await results.getByRole("link", { name: /Two-factor sign-in/ }).click();
  await expect(page).toHaveURL(/\/help\/security/);
  await expect(page.getByRole("heading", { name: "Security", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "On this page" })).toContainText("Two-factor sign-in");

  // Empty-state alias links land on the real topic.
  await page.goto("/help/search");
  await expect(page).toHaveURL(/\/help\/library$/);
  await expect(page.getByRole("cell", { name: "has:", exact: true })).toBeVisible();

  // The shortcuts topic is generated from the registry.
  await page.goto("/help/shortcuts");
  await expect(page.getByRole("region", { name: "Inbox" })).toContainText("Archive");
  await expect(page.getByRole("region", { name: "Chrome extension" })).toContainText("Alt");

  await page.keyboard.press("Control+k");
  await page.keyboard.type("reminders");
  await expect(page.getByRole("option", { name: /Help: Notifications/ })).toBeVisible();
  await page.getByRole("option", { name: /Help: Notifications/ }).click();
  await expect(page).toHaveURL(/\/help\/notifications$/);
});
