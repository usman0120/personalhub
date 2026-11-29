# ADR-011: Per-session 2FA via custom tokens

Status: Accepted · 29 Nov 2026

## Context
Firebase's built-in multi-factor auth needs Identity Platform, which isn't part of the Spark plan.
The hub needs a second factor (an authenticator app) and a way to see and revoke signed-in devices,
at $0.

## Decision
- The first factor stays Firebase Auth (Google or password). That token alone opens **no data**.
- The server issues a **hub session**:
  - Each session is a record in `sessions/{sid}`.
  - The server signs in with `createCustomToken(uid, { sid, mfa })`, and the client then calls
    `signInWithCustomToken`.
  - The developer claims stay in this device's ID tokens across refreshes. Another device that knows
    only the password never gets a `sid`.
- **Firestore rules:** `isOwner()` also requires a `sid` claim whose session belongs to the user, is
  unrevoked and is unexpired. That costs one `get()` per request.
- **API:** `route()` also requires a `sid` claim whose session belongs to the user, is unrevoked and
  is unexpired, on every ID-token route. The exceptions are `firstFactor` routes: `/api/me`,
  `/api/auth/session` and `/api/auth/mfa/verify`.
- **TOTP (RFC 6238, ±1 step, replay-protected):**
  - Uses `otplib`.
  - The secret is AES-256-GCM-encrypted in `private/{uid}/mfa/totp`.
  - The 10 recovery codes are stored as peppered SHA-256 hashes.
  - 5 wrong codes lock it for 15 minutes.
- **Before enrolment,** `/api/auth/session` issues a session right after the first factor, so the
  owner is never locked out by the rollout. After enrolment, only a TOTP or recovery code issues one.
  Enrolling signs out every other session.
- **Sessions:**
  - Sessions expire after 30 days idle; `lastSeenAt` and `expiresAt` are extended hourly by API calls.
  - A device listens to its own session doc and signs out as soon as it is revoked.
  - Rules deny new reads and writes immediately. An already-open listener on a revoked device stops
    at its next token refresh (≤ 1 h) at the latest.
- **Sensitive actions** (create a capture token, add an AI key, export, delete all, turn off 2FA)
  need a code if this session's last one is older than 15 minutes (`MFA_REQUIRED` with
  `stepUp: true`). The client prompts and retries.

## Consequences
- The claim is named `mfa`, but the rules gate on `sid`. Before enrolment a session exists with
  `mfa: false`. This differs from the release plan's "`token.mfa == true`" so that turning on 2FA
  stays optional and reversible.
- Admin re-authentication (`reauthenticateWithPopup`) would replace the custom-token credential and
  drop `sid`, so "delete all" uses the 2FA step-up (or a sign-in less than 5 minutes old when 2FA is
  off) instead.
