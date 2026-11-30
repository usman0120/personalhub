import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs against `next dev` with the Firebase Emulator Suite and the mock AI provider.
 * Start emulators first: `npm run emulators`, then `node scripts/seed-emulator.mjs <owner email>`.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: 0,
  // One `next dev` server compiles routes on demand; more workers just cause timeouts.
  workers: 2,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /security\.spec|files\.spec|notifications\.spec|extension\.spec|ai\.spec|opportunities\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testIgnore: /security\.spec|files\.spec|notifications\.spec|extension\.spec|ai\.spec|opportunities\.spec/ },
    // Share the inbox/tasks and count files or run the cron, so they run alone (desktop) after the parallel projects.
    { name: "files", use: { ...devices["Desktop Chrome"] }, testMatch: /files\.spec|extension\.spec/, dependencies: ["desktop", "mobile"] },
    // Any open app consumes due reminders, so this runs with no other page open.
    { name: "notifications", use: { ...devices["Desktop Chrome"] }, testMatch: /notifications\.spec/, dependencies: ["files"] },
    // Turns on AI + auto-apply for the shared owner, so it runs after the parallel projects.
    { name: "ai", use: { ...devices["Desktop Chrome"] }, testMatch: /ai\.spec/, dependencies: ["notifications"] },
    // Own project: ai.spec toggles Auto-apply, which the opportunity test relies on.
    { name: "opportunities", use: { ...devices["Desktop Chrome"] }, testMatch: /opportunities\.spec/, dependencies: ["ai"] },
    // 2FA enrolment and "sign out everywhere" revoke every session of the shared test owner, so this
    // spec runs last.
    { name: "security", use: { ...devices["Desktop Chrome"] }, testMatch: /security\.spec/, dependencies: ["opportunities"] },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run dev", url: "http://localhost:3000/api/health", reuseExistingServer: true, timeout: 120_000 },
});
