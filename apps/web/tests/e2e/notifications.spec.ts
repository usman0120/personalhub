import { expect, test, type Page } from "@playwright/test";

// v1.1 §4: settings, in-app exact reminders and the daily cron (FCM is replaced by the dev log driver).
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";
const cronSecret = process.env.CRON_SECRET ?? "dev-cron-secret-local-only";

// The cron run stamps due reminders as sent, so these run in order (in-app reminder first).
test.describe.configure({ mode: "serial" });

async function signIn(page: Page) {
  await page.goto("/signin");
  // Click only after hydration: on a cold dev server an early click submits the plain HTML form.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("textbox", { name: "Quick capture" })).toBeVisible({ timeout: 20_000 });
}

test("notification settings render and save", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/notifications");
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  const weekly = page.getByRole("switch", { name: "Weekly review" });
  const before = await weekly.getAttribute("aria-checked");
  await weekly.click();
  await expect(weekly).not.toHaveAttribute("aria-checked", before!);
  await weekly.click();
  await expect(page.getByText(/Exact-time reminders: in the app/)).toBeVisible();
});

test("a due reminder pops up in the open app", async ({ page }) => {
  await signIn(page);
  const box = page.getByRole("textbox", { name: "Quick capture" });
  const title = `e2e remind ${Date.now()}`;
  await box.fill(`todo: ${title} tomorrow`);
  await box.press("Enter");
  await expect(page.getByText("Task saved").first()).toBeVisible();
  await page.getByRole("navigation", { name: test.info().project.name === "mobile" ? "Mobile" : "Main" }).locator('a[href="/tasks"]').click();
  const row = page.getByRole("listitem").filter({ hasText: title });
  await row.getByRole("button", { name: "Task options" }).click();
  const past = new Date(Date.now() - 60_000);
  const local = new Date(past.getTime() - past.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await page.getByLabel("Reminder").fill(local);
  await page.keyboard.press("Escape");
  await expect(page.getByText(`Reminder: ${title}`)).toBeVisible({ timeout: 45_000 });
});

test("daily cron needs the secret and sends the briefing", async ({ request }) => {
  expect((await request.get("/api/cron/daily")).status()).toBe(401);
  const res = await request.get("/api/cron/daily", { headers: { authorization: `Bearer ${cronSecret}` } });
  expect(res.status()).toBe(200);
  const outbox = (await (await request.get("/api/dev/notifications")).json()).data as Array<{ title: string }>;
  expect(outbox.some((n) => /your day/.test(n.title))).toBe(true);
});
