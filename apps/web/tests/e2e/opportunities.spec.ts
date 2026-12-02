import { expect, test, type Page } from "@playwright/test";

// v1.1 §6.4: an item becomes an Opportunity with a deadline and shows up grouped by status.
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

test("track an internship: kind, deadline, status groups", async ({ page }) => {
  await signIn(page);
  const title = `Remote internship ${Date.now()}`;
  const box = page.getByRole("textbox", { name: "Quick capture" });
  await box.fill(`note: ${title}`);
  await box.press("Enter");
  await expect(page.getByText(/saved to Inbox/)).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/inbox"]').click();
  await page.getByRole("main").getByRole("button", { name: title }).first().click();

  await page.getByRole("combobox", { name: "Kind" }).selectOption("opportunity");
  const opp = page.getByRole("region", { name: "Opportunity" });
  await expect(opp).toBeVisible();
  await opp.getByLabel("Organisation").fill("Acme Labs");
  await opp.getByLabel("Organisation").blur();
  const d = new Date(Date.now() + 3 * 86_400_000);
  await opp.getByLabel("Deadline").fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
  await expect(opp.getByLabel("Organisation")).toHaveValue("Acme Labs");

  await page.getByRole("dialog", { name: "Item" }).getByRole("button", { name: "Close" }).first().click();
  await expect(page.getByRole("dialog", { name: "Item" })).toHaveCount(0);
  // In-app navigation: a full reload could drop the not-yet-sent write (memory cache in test browsers).
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/opportunities"]').click();
  const saved = page.getByRole("region", { name: "Saved" });
  const row = saved.getByRole("listitem").filter({ hasText: title });
  await expect(row).toContainText("Acme Labs");
  await expect(row).toContainText("in 3 days");
  await row.getByRole("combobox").selectOption("applied");
  await expect(page.getByRole("region", { name: "Applied" }).getByRole("listitem").filter({ hasText: title })).toBeVisible();
});
