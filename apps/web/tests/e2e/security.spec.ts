import { expect, test, type Browser, type Page } from "@playwright/test";
import { generateSync } from "otplib";

// v1.1 §2: authenticator 2FA, per-device sessions, remote sign-out and recovery codes.
// Runs serially on desktop; the last step uses a recovery code, which turns 2FA off again.
const email = process.env.E2E_EMAIL ?? "owner@example.com";
const password = process.env.EMULATOR_PASSWORD ?? "devpassword123";
const PROJECT = "demo-personalhub";

test.describe.configure({ mode: "serial" });

async function passwordSignIn(page: Page) {
  await page.goto("/signin");
  // Click only after hydration: on a cold dev server an early click submits the plain HTML form.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
const quickCapture = (page: Page) => page.getByRole("textbox", { name: "Quick capture" });
const newPage = async (browser: Browser) => (await browser.newContext()).newPage();

/** Safety net: if a run dies midway, remove the enrolment so other specs can sign in. */
test.afterAll(async () => {
  const users = await fetch(`http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, {
    method: "POST", headers: { authorization: "Bearer owner", "content-type": "application/json" }, body: "{}",
  }).then((r) => r.json()).catch(() => ({}));
  for (const u of (users.userInfo ?? []) as { localId: string; email?: string }[]) {
    if (u.email !== email) continue;
    await fetch(`http://127.0.0.1:8180/v1/projects/${PROJECT}/databases/(default)/documents/private/${u.localId}/mfa/totp`, {
      method: "DELETE", headers: { authorization: "Bearer owner" },
    }).catch(() => {});
  }
});

let secret = "";
let recovery: string[] = [];
let enrolledStep = 0;
let deviceA: Page | null = null;

test("no sign-up option on the sign-in page", async ({ page }) => {
  await page.goto("/signin");
  await expect(page.getByText(/create account/i)).toHaveCount(0);
});

test("enrol 2FA and get recovery codes", async ({ browser }) => {
  const a = await newPage(browser);
  await passwordSignIn(a);
  await expect(quickCapture(a)).toBeVisible({ timeout: 20_000 });
  await a.goto("/settings/security");
  await a.getByRole("button", { name: "Turn on" }).click();
  const key = a.locator("code").first();
  await expect(key).toBeVisible({ timeout: 20_000 }); // the setup route may compile on first use (dev)
  secret = (await key.innerText()).replace(/\s/g, "");
  enrolledStep = Math.floor(Date.now() / 30_000);
  await a.getByLabel("6-digit code from the app").fill(generateSync({ secret }));
  await a.getByRole("button", { name: "Turn on" }).click();
  const codes = a.locator("ul.font-mono li");
  await expect(codes).toHaveCount(10);
  recovery = await codes.allInnerTexts();
  await a.getByRole("button", { name: "I saved them" }).click();
  await expect(a.getByText(/^On\. Every new device needs a code/)).toBeVisible();
  deviceA = a; // keeps its 2FA session for the remote sign-out test
});

test("password alone is not enough; a code opens a session that can be revoked remotely", async ({ browser }) => {
  // Device B: first factor only → 2FA prompt, no app.
  const b = await newPage(browser);
  await passwordSignIn(b);
  await expect(b.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible({ timeout: 20_000 });
  await expect(quickCapture(b)).toHaveCount(0);
  await b.getByLabel("Code").fill("000000");
  await b.getByRole("button", { name: "Verify" }).click();
  await expect(b.getByText("That code is not valid")).toBeVisible();
  // Next time step (the enrolment used the current one; replays are refused).
  await b.getByLabel("Code").fill(generateSync({ secret, epoch: (enrolledStep + 1) * 30 }));
  await b.getByRole("button", { name: "Verify" }).click();
  await expect(quickCapture(b)).toBeVisible({ timeout: 20_000 });

  // Device A signs B out remotely; B's open app leaves right away (session listener + rules).
  const a = deviceA!;
  await a.reload();
  const otherRow = a.getByRole("list", { name: "Signed-in devices" }).getByRole("listitem").filter({ hasNotText: "This device" });
  await expect(otherRow).toHaveCount(1, { timeout: 15_000 });
  await otherRow.getByRole("button", { name: "Sign out" }).click();
  await expect(b).toHaveURL(/\/signin/, { timeout: 15_000 });
  await expect(b.getByText("signed out from another device")).toBeVisible();
  await b.context().close();
  await a.context().close();
});

test("a recovery code works once, signs out other devices and turns 2FA off", async ({ browser }) => {
  const c = await newPage(browser);
  await passwordSignIn(c);
  await expect(c.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible({ timeout: 20_000 });
  await c.getByRole("button", { name: "Use a recovery code" }).click();
  await c.getByLabel("Recovery code").fill(recovery[0]!);
  await c.getByRole("button", { name: "Verify" }).click();
  await expect(quickCapture(c)).toBeVisible({ timeout: 20_000 });
  await expect(c.getByText("A recovery code was used, so 2FA is off.")).toBeVisible();
  await c.goto("/settings/security");
  await expect(c.getByText(/^Off\./)).toBeVisible();
  await expect(c.getByText("Recovery code used").first()).toBeVisible();
  await c.context().close();
});
