PersonalHub is owner-only: only your allow-listed email can sign in, and there is no sign-up.

## Two-factor sign-in (2FA)

1. Settings › Security › **Turn on 2FA**.
2. Scan the QR code with an authenticator app (Google Authenticator, Aegis, 1Password…) and enter a code.
3. Save the **10 recovery codes** somewhere safe, offline. Each works once if you lose your phone.

With 2FA on, a password or Google sign-in alone isn't enough: every new session needs a code. Sensitive actions ask for a fresh code (step-up):
- creating tokens
- connecting the extension
- turning 2FA off
- deleting data

Using a recovery code signs out your other devices and turns 2FA off, so you can set it up again on a new phone.

## Sessions

Settings › Security › **Signed-in devices** lists each session with its device, browser, location hint and last activity. Sign out one, or **Sign out everywhere**. A revoked device is signed out within moments.

## Alerts

You get a notification, which ignores quiet hours, when:
- a new device signs in
- 2FA is turned on or off
- a recovery code is used
- a token is created

## Connected apps

The extension and your API tokens, each with its scopes and last use. Revoke any one without affecting the others.

## Security log

Every sign-in and security change is recorded with time and device. You can read the log but not edit it.

## What's protected

- AI keys are encrypted on the server.
- Files are private, with short-lived links.
- The database only accepts requests from your current, valid session.
- Passwords and 2FA secrets for other services must never be stored here. See [Accounts](/help/accounts).
