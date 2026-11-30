# 03 — API (Next.js route handlers)

All routes: `runtime = "nodejs"`, JSON in/out, Zod-validated, response envelope:

```ts
type Ok<T> = { ok: true; data: T };
type Err = { ok: false; error: { code: "UNAUTHENTICATED"|"FORBIDDEN"|"INVALID_INPUT"|"NOT_FOUND"
                               |"RATE_LIMITED"|"UPSTREAM_ERROR"|"AI_NOT_CONFIGURED"|"INTERNAL";
                               message: string; details?: unknown } };
```

**Auth modes**
- `idToken`: `Authorization: Bearer <Firebase ID token>`; server `verifyIdToken(token, true)`
  (checks revocation), requires `email_verified` and email ∈ `OWNER_EMAILS`.
- `captureToken`: `Authorization: Bearer ph_<random>`; server looks up
  `captureTokens/{sha256(pepper+token)}`, rejects revoked, updates `lastUsedAt` (at most once/hour).
- Routes accepting both are marked `idToken | captureToken`.

**Cross-cutting:** rate limit per uid (default 60 req/min overall, AI routes 10/min and
`dailyRequestLimit`/day) · request body max 1 MB (images go client-side compressed, ≤ 1.5 MB
for vision only) · CORS: only `APP_ORIGIN` and `chrome-extension://{EXTENSION_IDS}` ·
no secrets or stack traces in errors · structured server logs without item content.

## Capture & items

### `POST /api/capture` — `idToken | captureToken`
Create an item from any client.
```ts
in:  { url?: string; title?: string; text?: string; selection?: string; note?: string;
       kind?: "link"|"note"|"idea"; areaId?: string; tags?: string[];
       source: "extension"|"share"|"api"|"web"; faviconUrl?: string;
       runUnfurl?: boolean /* default true when url */; runAi?: boolean /* default settings.ai.suggestOnCapture */ }
out: { itemId: string; duplicateOf?: string; status: "inbox"|"active" }
```
Steps: validate (at least `url` or `text`) → if `text` contains a URL and no `url`, extract
first URL → normalise + hash → **dedupe**: if a non-deleted item has the same `urlHash`,
append the new note/selection to it, bump `updatedAt`, return `duplicateOf` → detect
platform → `applyRules` → write item → if `runUnfurl`, call unfurl inline with a 4 s
budget (else leave `unfurl.status = "pending"` for the client to trigger) → if `runAi` and
area allows AI, enqueue by setting `ai.status = "pending"` (client or extension calls
`/api/ai/suggest`).

### `POST /api/unfurl` — `idToken | captureToken`
`in: { itemId: string }` or `{ url: string }` (preview only, nothing saved)
`out: { title?, description?, siteName?, imageUrl?, faviconUrl?, canonicalUrl?, status }`
Safe fetch (see 07-SECURITY §SSRF): http/https only, DNS resolve and block private/
loopback/link-local/metadata ranges on every redirect (max 3), 5 s timeout, 1 MB cap,
`text/html` only, custom User-Agent. Parse `<title>`, OpenGraph, Twitter Card, JSON-LD
`name/description`, `<link rel=icon>`. For instagram/tiktok/facebook/linkedin a login wall
is expected → `status: "blocked"`, keep URL + platform; never retry with tricks.

### `GET /api/taxonomy` — `idToken | captureToken (read:taxonomy)`
`out: { areas: Area[]; tags: {slug,name}[]; projects: {id,name}[] }` (for extension pickers).

## AI

### `POST /api/ai/suggest` — `idToken | captureToken`
`in: { itemId: string; force?: boolean }`
Builds input from item (title, url, domain, platform, description, note, selection,
`image.ocrText`), existing areas/tags (so AI reuses them) → runs `classify` (+ `summarize`
if description/note is long) → validates JSON against `SuggestionSchema` → writes
`ai.status = "suggested"` and `ai.suggestion` → if `autoApply.enabled` and
`confidence ≥ minConfidence`, applies allowed fields and sets `ai.status = "accepted"`.
Refuses with `FORBIDDEN` if the item's area has `aiAllowed: false`.

### `POST /api/ai/vision` — `idToken`
`in: { image: base64 webp (≤ 1.5 MB), hint?: string }` → `out: { ocrText, description, suggestedTitle }`

### `POST /api/ai/chat` — `idToken` (streaming, `text/event-stream`)
`in: { conversationId?: string; message: string; contextItemIds?: string[] }`
Server: if the message contains a URL → unfurl it; retrieve up to 8 relevant items via the
client-sent `contextItemIds` (client runs MiniSearch and sends ids) → call `chat` model with
system prompt (06-AI §5) and tool schema for **proposed actions** → stream text; final event
carries `actions[]` (status `proposed`). Persist both messages.

### `POST /api/ai/actions/apply` — `idToken`
`in: { conversationId, messageId, actionId, edits?: object }` → applies one proposed action
(after Zod validation of payload + edits) → marks it `applied` → returns created/updated ids.

### `POST /api/ai/test` — `idToken`
`in: { providerId, model? } | { task }` → sends a 1-token ping to that provider, or to the model the
task resolves to (explicit → classify → smart default) → `{ ok, latencyMs, model, providerId }`.
Settings › AI "Test all tasks" calls it once per task.

### `GET /api/ai/models?providerId=` — `idToken`
Lists model ids the stored key can use for text generation → `{ models: string[] }`. Feeds the
model picker in Settings › AI so retired or misspelled ids are caught before a task runs.

### `POST /api/ai/write` — `idToken` (v1.1 §6.5)
`{ itemId, action: improve|shorten|professional|translate|tasks|reply, text }` → `{ text }` or
`{ tasks }`. A proposal only; nothing is written.

### `POST /api/ai/embed`, `POST /api/ai/embed-query` — `idToken` (v1.1 §6.3)
Embeds items (hash-cached, AI-off areas skipped) / a query or document text → `{ vector }`.

### `GET /api/backups`, `POST /api/backups` — `idToken` (v1.1 §8.3)
`GET` → `{ enabled, backups: [{ key, at, bytes, counts }] }` (newest first, max 8).
`POST { action: "run" }` backs up now; `POST { action: "url", key }` → a 5-minute download URL for one of
the owner's own backups. The Sunday cron run calls the same backup function.

### `POST /api/ai/digest` — `idToken` (v1.1 §6.7)
`{ period: "day" | "week" }` → `{ text, ai: boolean, itemIds }`. Read-only; falls back to the
deterministic paragraph (`ai: false`) when AI is off, fails or is over budget.

## Settings & secrets

### `PUT /api/settings/ai-key` — `idToken`
`in: { providerId, type, label, apiKey, baseUrl? }` → validates baseUrl (https, not private
IP) → encrypts with AES-256-GCM (`KEY_ENCRYPTION_SECRET`, random 12-byte IV) → stores in
`private/{uid}/aiKeys/{providerId}` → updates `settings.ai.providers[]` (`hasKey`, `last4`).
Key never returned.

### `DELETE /api/settings/ai-key/{providerId}` — `idToken`

### `GET /api/tokens` · `POST /api/tokens` · `DELETE /api/tokens/{id}` — `idToken`
POST `in: { name, scopes }` → generates `ph_` + 32 random bytes base64url → stores hash →
returns the plaintext **once**. GET lists `{ id(last4-based), name, scopes, createdAt,
lastUsedAt, revokedAt }`.

## Storage (only when `STORAGE_DRIVER=r2`)

### `POST /api/storage/upload-url` — `idToken`
`in: { itemId, mime: "image/webp"|"image/png"|"image/jpeg", bytes ≤ 5 MB }` →
`out: { key: "u/{uid}/{itemId}/{uuid}.webp", url (presigned PUT, 5 min) }`

### `GET /api/storage/view-url?key=…` — `idToken`
Checks the key prefix is `u/{uid}/` → presigned GET (10 min).

### `DELETE /api/storage/object?key=…` — `idToken`

## Import & export

### `POST /api/import/parse` — `idToken`
`in: multipart file (≤ 5 MB): Chrome/Edge/Firefox bookmarks HTML | .txt URL list | .csv`
→ `out: { entries: Array<{ url, title, folderPath, addDate? }>, duplicatesInFile }`
(no writes; the client reviews, then writes in batches of ≤ 400 with `source: "import"`,
folder path converted to tags, status `inbox`).

### Export (client-side, no route)
Settings → Export builds a ZIP in the browser: `items.json`, `projects.json`, `tasks.json`,
`accounts.json`, `rules.json`, `settings.json`, plus `markdown/` (one `.md` per item with
front-matter) and `items.csv`. Never includes AI keys or tokens.

## Health

### `GET /api/health` — public → `{ ok: true, version, time }` (no data).

## v1.1 security routes (§2, ADR-011)

All return the standard envelope. **`firstFactor`** routes accept a Firebase ID token without a hub
session; every other ID-token route needs a live session (`sid` claim), or it gets `MFA_REQUIRED`
(no session) or `UNAUTHENTICATED` (revoked/expired). Sensitive routes answer `MFA_REQUIRED` with
`details.stepUp = true` when the last 2FA code on this session is older than 15 minutes.

| Route | Auth | In → Out |
|---|---|---|
| `POST /api/auth/session` | firstFactor | `{}` → `{ customToken }` (no 2FA yet) · `{ mfaRequired: true }` · `{ active: true }` |
| `POST /api/auth/mfa/verify` | firstFactor | `{ code } \| { recoveryCode }` → `{ customToken, reenrol }`; a recovery code revokes all sessions and turns 2FA off |
| `POST /api/auth/mfa/setup` | session | `{}` → `{ secret, uri, qr }` (pending secret stored encrypted) |
| `POST /api/auth/mfa/enable` | session | `{ code }` → `{ recoveryCodes: string[10] }`; other sessions revoked |
| `POST /api/auth/mfa/disable` | session | `{ code } \| { recoveryCode }` → `{ enabled: false }` |
| `POST /api/auth/mfa/stepup` | session | `{ code?, purpose?: "export" }` → `{ fresh: true }` or `MFA_REQUIRED` (stepUp) |
| `GET /api/auth/sessions` | session | → `SessionInfo[]` (this device first) |
| `POST /api/auth/sessions` | session | `{ sid } \| { scope: "others"\|"all" }` → `{ revoked }`; `all` also revokes refresh tokens |
| `GET /api/me` | firstFactor | → `{ uid, email, session \| null, mfa: { enabled, recoveryRemaining, reenrolRequired }, storage }` |

Step-up guarded: `POST /api/tokens`, `PUT /api/settings/ai-key`, `POST /api/data/delete-all`
(without 2FA: sign-in < 5 min), export (client calls `stepup` with `purpose: "export"`).
Auth routes use their own rate-limit buckets (`auth` 20/min, `mfa` 10/min).

## v1.1 files (§3, ADR-010)

| Route | Auth | In → Out |
|---|---|---|
| `POST /api/files/upload-url` | session or capture token (`files:upload`) | `{ itemId, name, mime, bytes, originalBytes, sha256, width?, height?, thumbBytes? }` → `{ fileId, url, thumbUrl, elsewhere }` or `{ fileId, duplicate: true }` |
| `POST /api/files/complete` | same | `{ fileId }` → `{ fileId, linked, bytes }` (HEAD-verified; links `items.attachments`) |
| `GET /api/files/{id}?variant=thumb\|full` | session | → `{ url, expiresIn: 600 }` |
| `DELETE /api/files/{id}` | session | deletes objects and metadata, unlinks from the item |
| `POST /api/files/purge-item` | session | `{ itemId }` → `{ deleted }` (called when an item is purged) |
| `GET /api/files/usage` | session | → `{ driver, configured, files, bytes, savedBytes, limitBytes }` |
| `POST /api/storage/test` | session | → `{ ok, steps: { upload, read, delete } }` (1 KB round trip) |

Allowed types: images, PDF, text/Markdown/CSV, Office, ZIP; 25 MB each, 20 per item.

## v1.1 notifications (§4, ADR-012)

| Route | Auth | In → Out |
|---|---|---|
| `POST /api/notifications/devices` | session | `{ token, name, platform }` → `{ id }` |
| `PATCH /api/notifications/devices/{id}` | session | `{ name }` |
| `DELETE /api/notifications/devices/{id}` | session | removes the device (it stops receiving) |
| `POST /api/notifications/test` | session | → `{ sent }` |
| `GET /api/cron/daily` | `Bearer CRON_SECRET` (Vercel Cron) | reminders, renewals, briefing, Sunday weekly review |
| `GET /api/cron/reminders` | `Bearer CRON_SECRET` | due reminders only (for an optional external trigger) |
