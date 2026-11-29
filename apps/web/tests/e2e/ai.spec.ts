import { expect, test, type Page } from "@playwright/test";

// v1.1 §6 with the mock AI provider (AI_MOCK=1): Smart capture writes allowed fields directly,
// labels them "AI added … · Undo", and Undo restores the previous values.
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";

test.describe.configure({ mode: "serial" });

async function signIn(page: Page) {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("textbox", { name: "Quick capture" })).toBeVisible({ timeout: 20_000 });
}

async function setSwitch(page: Page, name: string, on: boolean) {
  const s = page.getByRole("switch", { name, exact: true });
  if ((await s.getAttribute("aria-checked")) !== String(on)) await s.click();
  await expect(s).toHaveAttribute("aria-checked", String(on));
}

test("Smart capture: AI added tags, description and key-point notes, then Undo", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/ai");
  await setSwitch(page, "Enable AI", true);
  await setSwitch(page, "Suggest on capture", true);
  await setSwitch(page, "Auto-apply", true);
  for (const f of ["Tags", "Description", "Key-point notes"]) {
    const box = page.getByRole("checkbox", { name: f, exact: true });
    // Controlled by saved settings: the state flips after the write round-trips.
    if (!(await box.isChecked())) await box.click();
    await expect(box).toBeChecked();
  }

  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/"]').click();
  const box = page.getByRole("textbox", { name: "Quick capture" });
  const note = `smart ${Date.now()}`;
  await box.fill(`https://smart-${Date.now()}.invalid/guide ${note}`);
  await box.press("Enter");
  await expect(page.getByText(/saved to Inbox/)).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/inbox"]').click();
  await page.getByRole("button", { name: /smart-/ }).first().click();

  const status = page.getByRole("status").filter({ hasText: "AI added:" });
  await expect(status).toContainText(/tags/, { timeout: 30_000 });
  await expect(status).toContainText(/notes/);
  const noteBox = page.getByRole("textbox", { name: "Note" });
  await expect(noteBox).toHaveValue(/## AI notes\n- Lists SaaS/);

  await status.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("AI changes undone")).toBeVisible();
  await expect(status).toHaveCount(0);
  await expect(noteBox).not.toHaveValue(/AI notes/);
});

test("Assistant: hybrid retrieval finds the saved item and cites it as a source", async ({ page }) => {
  await signIn(page);
  // The Assistant needs a chat model to resolve on the client; with AI_MOCK the key is never used.
  await page.goto("/settings/ai");
  await expect(page.getByRole("button", { name: "Add provider" })).toBeVisible();
  await expect(page.getByText("No providers yet").or(page.getByRole("button", { name: /^Remove / }).first())).toBeVisible();
  if (await page.getByText("No providers yet").isVisible()) {
    await page.getByRole("button", { name: "Add provider" }).click();
    await page.getByLabel("API key").fill("mock-gemini-key-e2e");
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 20_000 }); // first call compiles the route in dev
    await expect(page.getByRole("button", { name: /^Remove / }).first()).toBeVisible();
  }
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/"]').click();
  const box = page.getByRole("textbox", { name: "Quick capture" });
  const word = `zeppelin${Date.now() % 100000}`;
  await box.fill(`idea: ${word} airship delivery service for Lahore`);
  await box.press("Enter");
  await expect(page.getByText(/saved to Inbox/)).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/assistant"]').click();
  const input = page.getByRole("textbox", { name: /message/i });
  await input.fill(`What did I save about ${word}?`);
  await input.press("Enter");
  const sources = page.getByLabel("Sources").last();
  await expect(sources).toContainText(word, { timeout: 30_000 });
  await sources.getByRole("button", { name: new RegExp(word) }).click();
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue(new RegExp(word));
});

test("Writing help: improve shows a diff; Accept updates the note, Discard leaves it", async ({ page }) => {
  await signIn(page);
  const title = `write ${Date.now()}`;
  const box = page.getByRole("textbox", { name: "Quick capture" });
  await box.fill(`note: ${title}`);
  await box.press("Enter");
  await expect(page.getByText(/saved to Inbox/)).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).locator('a[href="/inbox"]').click();
  await page.getByRole("main").getByRole("button", { name: title }).first().click();
  const note = page.getByRole("textbox", { name: "Note" });
  await note.fill("teh plan is simple");
  await page.getByRole("button", { name: "Writing help" }).click();
  await page.getByRole("menuitem", { name: "Improve writing" }).click();
  const diff = page.getByLabel("Proposed change");
  await expect(diff).toContainText("The plan is simple", { timeout: 20_000 });
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(note).toHaveValue("teh plan is simple");
  await page.getByRole("button", { name: "Writing help" }).click();
  await page.getByRole("menuitem", { name: "Improve writing" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Accept" }).click();
  await expect(note).toHaveValue("The plan is simple");
});
