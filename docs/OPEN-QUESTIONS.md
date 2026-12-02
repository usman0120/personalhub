# Open questions

Add questions/assumptions here while building.

## Waiting on the owner

- Does Cloudflare require a payment method to enable R2 on your account? (decides STORAGE_DRIVER; the
  `r2` adapter is implemented and off by default)
- Which free AI models are available on your keys today? (decides default taskModels — the UI lets you
  type any model id per task)
- ~~Chrome Web Store publishing or load-unpacked only?~~ v1.1: load unpacked from the hub's Download button with a stable ID; store listing prepared in `apps/extension/store/` for an optional Unlisted publish later.

## Assumptions made while building (v1)

1. **Milestone gates skipped.** All phases were built in one pass at the owner's request; the ★ gates
   (real daily use) still apply before calling v1 "done".
2. **Assistant proposals** use a fenced JSON block instead of native tool calls (ADR-008).
3. **Search index** is rebuilt in memory on load rather than persisted to IndexedDB (ADR-009).
4. **Imports** mark items with `rulesApplied: ["import:<id>"]` so the Inbox can filter "this import"
   without adding a new item field.
5. **Folder → tag mapping** uses the last folder of each bookmark path only.
6. **Undo from the extension** uses `DELETE /api/capture/{itemId}` (soft delete, only within 10
   minutes of capture). Not in 03-API originally; added to satisfy the popup's "Undo".
7. **`GET /api/me`** added so the client can confirm the owner allow-list (OWNER_EMAILS lives only on
   the server) and sign out non-owners immediately.
8. **`GET /api/storage/status`** reports the server storage driver for Settings › Storage.
9. **Rule ordering** uses up/down buttons rather than drag-and-drop (keyboard accessible, no extra
   dependency).
10. **Area AI default:** Personal and Finance seeded with AI off, as in 06-AI §6.
11. **Daily AI limit** resets at midnight UTC (usage docs are keyed by UTC date).
12. **Delete all data** requires a sign-in within the last 5 minutes (Google users are re-prompted;
    email/password users sign out and in again).
13. **Dev emulator ports** are 9199 (auth) and 8180 (Firestore); rules tests use 8087 so they never
    clash with a running dev emulator.
14. **Instagram/LinkedIn/TikTok/Facebook unfurls** are treated as `blocked` when the page only returns
    generic login-wall metadata.
15. **2FA rollout (v1.1 §2, ADR-011):** before you enrol, a session is issued right after the first
    factor, so deploying can't lock you out. Rules gate on the session (`sid`), not on `mfa == true`.
    After enrolment only a TOTP or recovery code opens a session.
16. **Recovery code** use turns 2FA off (`reenrolRequired`) and shows a red banner until you set it
    up again. The release plan says "forces re-enrolment"; a blocking screen was judged too risky.
17. **ua-parser-js v1 (MIT)** is used instead of v2, which is AGPL-3.0.
18. **Exact-time reminders without an external trigger:** per the owner, no cron-job.org or other
    third-party scheduler for now. Only Vercel's built-in daily cron (§4.3).
19. **"Upload original instead"** (§3.3) is an *Original quality* toggle in the item's Files
    section, applied before upload. Re-uploading later would need the original, which isn't kept.
20. **Paste/drop targets (§3.4):** Quick capture and the item detail. An Inbox card opens the item
    detail, which accepts drops, so cards don't get a separate drop zone.
21. **Dedupe:** an identical file (same SHA-256) on the same item isn't uploaded twice. On another
    item it is uploaded again and the toast says so (there is no shared object reference counting).
22. **Usage meter** counts the full-size objects; thumbnails (~30 KB each) aren't counted.
23. **Reminders without an external trigger:** exact-time reminders fire while the app is open (in-app
    ticker); otherwise they go out with the daily 08:00 run. Revisit if late reminders hurt.
24. **Timed due dates set a reminder at the due time** (§4.2 "set from the due date"); `!remind` with
    no time on a dated task means 09:00 that day.
25. **Extension "AI status line after saving"** (§5.3) depends on Smart capture (§6.2) and lands with
    step 7.
26. **Extension screenshots** are saved as a note item ("Screenshot · <page title>") with the image as
    an attachment, so an existing item for the same URL is never merged into.
27. **Smart capture defaults** (auto-apply on: tags, area, description, notes) apply to new hubs. An
    existing hub keeps its saved AI settings: turn on Settings › AI › Auto-apply and tick
    "Key-point notes".
28. **Undo** restores the values from before Smart capture ran. If the note was edited after that, Undo
    also reverts those edits to the note (simple and predictable; the note is visible before clicking).
29. **Duplicate warning** runs only after Quick capture (where the text is known at once), not after
    extension or share captures. Those still merge same-URL duplicates on save.
30. **AI digest** (§6.7) uses the `summarize` task model; the briefing summary is opt-in (off by default)
    because it costs one AI request a day. The weekly review AI paragraph is written on request, not
    stored.
31. **Backups** (§8.3) are stored at R2 `backups/{uid}/<ISO time>.zip` with the same JSON layout as the
    manual export, so one restore path handles both. The list of the last 8 is kept on the user doc
    (`backup`), which avoids an R2 list call. A **Back up now** button was added for testing and peace of
    mind. A backup made on a Sunday blocks another automatic one for 20 h. Backups require R2; without it
    Home keeps the "export a backup" nudge.
32. **Help links** in empty states point to `/help/<topic>`. The Help center itself is step 9, so
    until then these links 404.
33. **Extra `G` keys:** besides the spec's `G I/L/P/T/O`, `G H` (Home), `G A` (Assistant), `G R` (Weekly
    review) and `G S` (Settings) were added, since they cost nothing.
34. **44 px targets** are met by enlarging the hit area on touch screens (`pointer: coarse`) rather than
    making every button taller, which keeps the desktop density.
35. **Help content is Markdown, not MDX.** MDX would add new dependencies (`@next/mdx`/`@mdx-js`), which
    aren't pre-approved. The topics need no components, and the one generated page (Keyboard
    shortcuts) appends the registry list in code. Rendering reuses `react-markdown` + `remark-gfm`.
36. **Notifications help** describes the Vercel daily run plus in-app exact reminders instead of the
    cron-job.org setup in the spec, per the owner's decision not to use an external scheduler.
37. **`note:` prefix** (Help topic 2) is now stripped like `idea:`, and Library search accepts `type:` as
    an alias of `kind:` (Help topic 4). `has:file` and `has:attachment` are aliases of `has:files`.
38. **Mobile Lighthouse performance.** v1.1.0 shipped at Home 58 / Inbox 62 (desktop 98–99). In 1.1.1:
    Firebase loads lazily, the shell renders first, and the device cache shows at once (CHANGELOG
    1.1.1). That brought Home to 75 and Inbox to 64, with LCP 1.2 s and 3.4 s.
    - **Still below 90.** Total blocking time (1.3–2.2 s) is React DOM, Firestore SDK evaluation and
      shell hydration on a 4× throttled CPU.
    - **Options for the rest:**
      - start live sync only after the first interaction or a longer idle (fresher data arrives a
        few seconds later)
      - stop rendering the desktop sidebar on phones
      - render the Inbox detail lazily
      - longer term: a lighter data layer on startup (Firestore REST/Lite for the first read)
    - **Measure** against an emulator-only production build (all env overridden, see 09-TESTING),
      never against `.env.production.local`.
39. **Offline start** shows cached data from a previously verified device before the session is
    re-checked. The data is already on the device, and Firestore rules still protect the server. A
    failed re-check signs out and clears the cache.
40. **Main pages render before sign-in is known** (server-rendered shell, local data only). A
    signed-out visitor sees the empty shell for a moment before the redirect to sign-in. No data is
    shown, because the device cache only loads for a previously verified owner.
