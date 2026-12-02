import { expect, test, type Page } from "@playwright/test";

// v1.1 §3: R2 files with client-side compression. Locally R2 is the dev-only in-memory stand-in
// (R2_ENDPOINT → /api/dev/r2), so this exercises the real presign → PUT → HEAD → link flow.
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";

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

/** A noisy "photo" JPEG or a crisp "screenshot" PNG drawn in the page. */
async function makeImage(page: Page, kind: "photo" | "screenshot"): Promise<Buffer> {
  const b64 = await page.evaluate(async (k) => {
    const c = document.createElement("canvas");
    c.width = k === "photo" ? 3200 : 1400;
    c.height = k === "photo" ? 2400 : 900;
    const g = c.getContext("2d")!;
    if (k === "photo") {
      const img = g.createImageData(c.width, c.height);
      for (let i = 0; i < img.data.length; i += 4) {
        const x = (i / 4) % c.width;
        img.data[i] = (x / c.width) * 255 + Math.random() * 40;
        img.data[i + 1] = 120 + Math.random() * 60;
        img.data[i + 2] = 200 - (x / c.width) * 100;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    } else {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = "#111";
      g.font = "14px monospace";
      for (let y = 20; y < c.height; y += 18) g.fillText(`const value${y} = compute(${y}, "text stays sharp");`, 10, y);
    }
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), k === "photo" ? "image/jpeg" : "image/png", 0.97));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (const x of buf) s += String.fromCharCode(x);
    return btoa(s);
  }, kind);
  return Buffer.from(b64, "base64");
}

test("storage settings: test connection and switch to R2", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/storage");
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.getByText("upload: ok · read: ok · delete: ok")).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Storage mode").selectOption("r2");
  await expect(page.getByText(/Storage used/)).toBeVisible();
  // The next test signs in with a fresh browser context: make sure the setting reached Firestore.
  await expect(async () => {
    await page.reload();
    await expect(page.getByLabel("Storage mode")).toHaveValue("r2", { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
});

test("attach a photo, a screenshot and a PDF; compression only when it helps; purge deletes objects", async ({ page }) => {
  await signIn(page);
  const fileCount = async () => {
    await page.goto("/settings/storage");
    const t = await page.getByText(/· \d+ files/).innerText({ timeout: 15_000 });
    return Number(/· (\d+) files/.exec(t)![1]);
  };
  const before = await fileCount();
  await page.goto("/");
  const box = page.getByRole("textbox", { name: "Quick capture" });
  const title = `Files e2e ${Date.now()}`;
  await box.fill(title);
  await box.press("Enter");
  await expect(page.getByText(/saved to Inbox/)).toBeVisible();
  // In-app navigation: a full reload could drop a not-yet-sent write (memory cache in test browsers).
  const nav = test.info().project.name === "mobile" ? page.getByRole("navigation", { name: "Mobile" }) : page.getByRole("navigation", { name: "Main" });
  await nav.locator('a[href="/inbox"]').click();
  await expect(page.getByText(/to triage/).first()).toBeVisible({ timeout: 20_000 }); // dev may compile first
  await page.getByRole("button", { name: title }).first().click();
  const files = page.getByRole("region", { name: "Attachments" });
  await expect(files).toBeVisible();

  const photo = await makeImage(page, "photo");
  const shot = await makeImage(page, "screenshot");
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  await page.getByLabel("Choose files to attach").setInputFiles([
    { name: "photo.jpg", mimeType: "image/jpeg", buffer: photo },
    { name: "code.png", mimeType: "image/png", buffer: shot },
    { name: "doc.pdf", mimeType: "application/pdf", buffer: pdf },
  ]);
  await expect(files.getByRole("listitem")).toHaveCount(3, { timeout: 30_000 });
  await expect(files.getByText("photo.webp")).toBeVisible();
  await expect(files.getByText(/photo\.webp/).locator("..").getByText(/Saved .* \(\d+%\)/)).toBeVisible();
  // PDFs are stored unchanged.
  await expect(files.getByText("doc.pdf")).toBeVisible();
  await expect(files.getByText("doc.pdf").locator("..").getByText(/Saved/)).toHaveCount(0);
  // Thumbnails load through short-lived presigned URLs.
  await expect(files.locator("img").first()).toHaveAttribute("src", /X-Amz-Signature=/);

  // Trash keeps files; purging deletes the objects and metadata.
  await page.getByRole("button", { name: "Move to trash" }).click();
  await page.goto("/trash");
  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: title }).first();
  await row.getByRole("button", { name: "Delete forever" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByText("1 deleted forever")).toBeVisible({ timeout: 15_000 });
  await expect.poll(fileCount, { timeout: 20_000 }).toBe(before);
});

test("pasting a screenshot into Quick capture creates an image item", async ({ page }) => {
  await signIn(page);
  const png = await makeImage(page, "screenshot");
  await page.evaluate((b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "paste.png", { type: "image/png" }));
    const ta = document.querySelector<HTMLTextAreaElement>("textarea[aria-label='Quick capture']")!;
    ta.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, png.toString("base64"));
  await expect(page.getByText(/paste\.(png|webp) uploaded|uploaded/).first()).toBeVisible({ timeout: 30_000 });
});

test("automatic backups: back up to R2 now, then a dry-run restore preview that writes nothing (§8.3)", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/data");
  await page.getByRole("button", { name: "Back up now" }).click();
  await expect(page.getByText("Backup saved to R2")).toBeVisible({ timeout: 20_000 });
  const list = page.getByRole("list", { name: "Backups" });
  await expect(list.getByRole("listitem").first()).toContainText(/\d+ items/);
  await list.getByRole("button", { name: "Preview restore" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Restore preview" });
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  // Everything in a fresh backup already exists → all rows "overwrite", none new.
  const items = dialog.getByRole("row").filter({ hasText: /^items/i });
  await expect(items).toHaveCount(1);
  await expect(items.getByRole("cell").nth(2)).toHaveText("0");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  // Home shows when the last automatic backup ran.
  await page.goto("/");
  await expect(page.getByText(/^Last backup: \w+day$/)).toBeVisible({ timeout: 20_000 });
});
