# Changelog

All notable changes. Versions follow [SemVer](https://semver.org/); dates are UTC.

## [1.1.1] — unreleased

### Speed
- **Firebase SDK loads lazily.** Nothing on the startup path imports `firebase/*` statically (`lib/firebase/lazy.ts`). The Firestore SDK (~570 KB) is a separate chunk loaded after first paint. Auth starts without Google's popup helper (gapi); the sign-in page loads it only for a popup.
- **Instant start from the device cache.** A device verified before shows its cached profile, settings, security state and data at once (status `cached`) while Auth and Firestore load and re-check the session. A failed check still signs out and clears the cache.
- **The server renders the real shell.** For pages that only read local data (Home, Inbox, Library, Tasks, Projects, Opportunities, Review), so the capture box paints with the first HTML.
- **Lighter startup:**
  - The dialogs (capture, item drawer, 2FA prompt) and the background workers load after first paint. The workers run only once the session is confirmed.
  - chrono-node is English-only and loads on demand (warmed when the capture box is focused).
  - The search index rebuilds when the browser is idle.
  - The Inbox renders 60 rows at a time with "Show more".
- **Tab switching:** the router keeps visited pages for 5 minutes (`staleTimes`), the sidebar and bottom nav prefetch the main tabs, and a loading skeleton shows during a switch. Before, every switch was a server round trip to Vercel `iad1`.
- **Mobile Lighthouse** (median of 3, signed in, local emulator-only production build):

  | Page | Performance | LCP | Accessibility | Best practices |
  |---|---|---|---|---|
  | Home | 58 → 75 | 5.1 s → 1.2 s | 100 | 96 |
  | Inbox | 62 → 64 | 6.7 s → 3.4 s | 98 | 96 |

  **Still below the 90 target.** What remains is total blocking time (1.3–2.2 s) from React DOM, Firestore SDK evaluation and shell hydration on a 4× throttled CPU.

### Offline and sync
- **Offline start:**
  - The main screens (Home, Inbox, Library, Tasks, Projects) and a new `/offline` fallback page are precached on install.
  - An uncached page opened offline shows the fallback instead of the browser's error.
  - Offline with an expired sign-in token, a verified device keeps working from its last known session instead of hanging on the loading skeleton.
- **Queued work:**
  - Files attached offline are queued in IndexedDB (`personalhub-outbox`) and uploaded on reconnect; the toast says so.
  - Links captured offline get their preview fetched on reconnect.
  - AI follow-ups wait for the AI queue instead of failing.
  - Bulk move, tag and untag no longer hang offline.
- **Feedback:** an offline/sync banner shows "Offline — your changes are saved on this device and will sync", then "Syncing…", then "All changes synced". A write the server rejects on replay shows a toast instead of vanishing.
- **The share page** also works from the device cache.

### Fixes
- **CSP:** Help pages (and the new offline page) were statically generated, so their scripts carried no CSP nonce and the browser blocked them in production. Help search and other interactive parts didn't work in v1.1.0. They now render per request; the topic files ship with the server functions (`outputFileTracingIncludes`).
- **API calls** wait for Firebase Auth to restore the signed-in user (`authStateReady`) instead of failing with "Not signed in".

## [1.1.0] — 2026-11-30

Plan and acceptance criteria: `docs/v1.1-release.md`. Each step below is its own commit.

### Security (§2)
- **2FA:** two-factor sign-in with an authenticator app (TOTP) and 10 single-use recovery codes. Step-up (a fresh code) is required for tokens, connecting the extension, turning 2FA off and deleting data.
- **Sessions:** custom-token sessions with a server-side session record. Firestore rules require a live session, so a revoked device loses access within moments. Settings › Security lists signed-in devices, with sign out one or everywhere.
- **Alerts and logs:**
  - Security alerts (new sign-in, 2FA changes, recovery-code use, new tokens) ignore quiet hours.
  - Connected apps lists the extension and API tokens, each revocable on its own.
  - A read-only security log.
- **Accounts:** sign-up removed; only allow-listed owners can sign in.

### Files and storage (§3)
- **R2 attachments:** optional Cloudflare R2 attachments via presigned URLs, no SDK. 25 MB per file, 20 per item, executables refused.
- **Compression:** on-device in a Web Worker. Photos become WebP; an SSIM check keeps screenshots and text sharp; "Original quality" skips it. Thumbnails for the Library grid; duplicate files are stored once.
- **Usage:** Settings › Storage has a usage meter (warns at 80% of 10 GB) and a connection test. Purging from Trash deletes the R2 objects.

### Notifications (§4)
- **Delivery:** web push (FCM) per device, data-only messages rendered by the service worker, with quiet hours (default 23:00–07:00).
- **What notifies you:**
  - task reminders (`!remind 9am`, or a timed due date)
  - account renewals at 7 days and 1 day
  - opportunity deadlines at 3 days and 1 day
  - a daily briefing
  - the Sunday weekly review
- **Scheduling:** one Vercel daily cron (no external scheduler). Exact-time reminders pop up in the open app.

### Chrome extension (§5) — extension 1.1.1
- **Install:** stable ID in every profile; one build targets production; downloadable from Settings › Capture.
- **Connect** in one click (`/connect/extension`, needs 2FA step-up) with a scoped capture token per browser.
- **New features:**
  - "Save with note…"
  - the last 5 saves
  - screenshots of the tab or a region (compressed, attached in R2)
  - an AI status line
  - an offline queue

### AI (§6)
- **Smart capture:** reads article text (Readability), PDF text (unpdf) and screenshot text (vision), then one structured call. Auto-apply fills tags, area, description and key-point notes, labelled "AI added … · Undo". Content-hash cache; a pending queue processed in-app and by the cron.
- **Ask your hub:** semantic memory (256-dim embeddings in Firestore, client-side cosine), hybrid keyword and semantic retrieval, cited Sources, and new proposable Assistant actions. Settings › AI gets an "About me" profile.
- **Opportunities:** a new kind with organisation, type, status, deadline and next step, an Opportunities view, and deadline reminders.
- **Writing help:** improve, shorten, professional, translate EN ↔ UR, turn into tasks, draft a reply. Always shown as a word diff with Accept or Discard.
- **Related and duplicates:** "Related in your hub", and a likely-duplicate warning after Quick capture.
- **Digest:** an optional AI summary in the daily briefing, and a Weekly review page (`/review`) with an AI "week in review".
- **Defaults and status:** better defaults, "Test all tasks", and per-task model badges.

### Speed, data safety and polish (§8)
- **Faster start:** renders from the local cache without waiting for `/api/me`; lighter first-load bundle.
- **Backups:** weekly automatic backups to R2 on Sundays (last 8 kept), "Back up now", and a dry-run restore preview for every restore.
- **Home** is ordered by urgency: overdue → today → reminders → inbox → opportunities closing soon → recent. Empty cards are hidden.
- **Library:**
  - search operators (`tag:`, `-tag:`, `type:`/`kind:`, `area:`, `domain:`, `is:`, `has:files|note|url|image`, `before:`, `after:`)
  - a "Has files" filter
  - shift-click range selection
  - R2 thumbnails in the grid
- **Keyboard:** a `?` shortcuts sheet and `G` + letter navigation. Consistent page headers, empty states with Help links, ≥ 44 px touch targets, and axe-clean pages in light and dark themes.

### Help center (§7)
- **`/help`:** 18 topics (Markdown in `apps/web/content/help/`) with search, "On this page" and prev/next.
- **Entry points:** sidebar, `G ?`, Ctrl+K "Help: …", Settings "Learn more", and empty states.
- **Shortcuts:** the Keyboard shortcuts topic is generated from a single keybinding registry. A unit test fails if a shortcut has no help text.

### Fixes
- **Firestore and server:**
  - Rate limiter: an atomic increment replaces a contended transaction.
  - Storage usage no longer needs a filtered `sum()` index.
  - Timestamp conversion for reminder fields.
- **UI:**
  - A transient 429 no longer signs the owner out.
  - Undo toasts are optimistic.
  - Toasts no longer cover the mobile nav.
  - Opportunity "in N days" counts calendar days.
  - The Import step list is accessible.

### Release verification
- **Tests:** unit 138 · Firestore rules 37 · end-to-end 61 (desktop, mobile and the serial projects). All pass.
- **Lighthouse 12** (signed in; local production build with the emulators):

  | Page | Mobile performance | Desktop performance | Accessibility | Best practices |
  |---|---|---|---|---|
  | Home | 58 | 99 | 100 | 93 |
  | Inbox | 62 | 98 | 98 | 93–96 |

### Known issues
- **Mobile performance is below the 90 target** (58 and 62 on simulated slow 4G with a 4× CPU slowdown). The app runs the Firebase SDK (about 640 KB) and React before the first paint. The planned fix renders the shell and cached data first and loads Firestore after. Desktop performance is 98–99.
- **`npm audit`:** 4 high and 8 moderate issues, all transitive inside the Firebase SDKs (`@grpc/grpc-js`, `uuid`). The available fixes are a firebase-admin 14 major upgrade or a firebase downgrade, so they're deferred to a dependency-upgrade change.

### Upgrade notes
- **New env vars (all optional):**
  - `STORAGE_DRIVER=r2` and `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`
  - `NEXT_PUBLIC_FIREBASE_VAPID_KEY`
  - `CRON_SECRET`
  - `MFA_ISSUER`
- **Firestore rules** changed (sessions, audit, files, devices, embeddings; new item and task fields). Deploy them after the app.
- **Existing hubs** keep their saved AI settings. Turn on Settings › AI › Auto-apply and "Key-point notes" to get Smart capture's automatic filling.
- **Open questions:** decisions and assumptions are in `docs/OPEN-QUESTIONS.md` (15–37). Architecture decisions are ADR-010 to ADR-014.

## [1.0.0] — 2026-11

- **Initial release:**
  - capture (web, PWA share target, Chrome extension, capture API)
  - Inbox triage, Library, projects, tasks, ideas, decisions, the accounts registry
  - deterministic rules, an optional AI assistant with user keys
  - import and export, trash, offline-first client store
