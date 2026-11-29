# ADR-012: FCM notifications and scheduling on the free tier

Status: Accepted · 29 Nov 2026

## Context
Due dates and renewals were visible only while the app was open. Firebase Cloud Messaging (FCM) is
free on Spark. Vercel Hobby cron jobs run **once a day** with about one hour of precision. The owner
chose **not** to set up an external scheduler (cron-job.org or GitHub Actions) for now.

## Decision
- **Devices.** Each browser registers an FCM web-push token, obtained with the existing Serwist
  service worker registration and the `NEXT_PUBLIC_FIREBASE_VAPID_KEY`.
  - The token is stored server-side in `users/{uid}/devices/{sha256(token)[:32]}` (owner read-only in
    the rules).
  - Invalid tokens are pruned when a send fails.
  - The FCM sender id is taken from the web `appId`, so no extra environment variable is needed.
- **Payload.** Messages are data-only. `app/sw.ts` renders them in the `push` event and opens the
  exact link on `notificationclick`, so the service worker needs no Firebase SDK.
- **Daily run.** One Vercel Cron job, `/api/cron/daily` at `0 3 * * *` (08:00 Pakistan time),
  protected by `CRON_SECRET`, sends:
  - due reminders (idempotent via `notifiedAt`)
  - renewal alerts 7 days and 1 day before a renewal date
  - the briefing
  - the Sunday weekly review
- **Exact-time reminders.** While the app is open, a 30-second ticker shows reminders at their exact
  time and stamps `notifiedAt`. With the app closed, reminders arrive with the next daily run.
  `/api/cron/reminders` exists for a future external trigger.
- **Quiet hours.** Non-security pushes are held during quiet hours and retried on the next run.
  Security alerts (new sign-in, repeated wrong 2FA codes, 2FA turned off) always go out.
- **Local and e2e runs.** Under the emulators, pushes go to an in-memory outbox
  (`GET /api/dev/notifications`) instead of FCM.

## Consequences
- With the app closed, reminders can be up to a day late. That is accepted until an external trigger
  is added (one line in Settings › Notifications explains it).
