import { ok, route } from "@/lib/api/server";
import { r2Configured, storageDriver } from "@/lib/storage/r2";
import { loadMfa, requireSession } from "@/lib/server/security";

export const runtime = "nodejs";

/**
 * Confirms the signed-in account is on the owner allow-list (route() rejects others with FORBIDDEN)
 * and reports this device's hub session and 2FA state. Accepts first-factor tokens.
 */
export const GET = route(
  ["idToken"],
  async (req, auth) => {
    const [session, mfa] = await Promise.all([
      auth.sid ? requireSession(auth.uid, auth.sid).catch(() => null) : Promise.resolve(null),
      loadMfa(auth.uid),
    ]);
    return ok(req, {
      uid: auth.uid,
      email: auth.email,
      session: session ? { id: auth.sid!, mfa: session.mfa, lastMfaAt: session.lastMfaAt?.toMillis() ?? null } : null,
      mfa: {
        enabled: mfa.enabled,
        recoveryRemaining: mfa.recoveryHashes?.length ?? 0,
        reenrolRequired: Boolean((mfa as { reenrolRequired?: boolean }).reenrolRequired),
      },
      storage: { driver: storageDriver(), configured: r2Configured() },
    });
  },
  { firstFactor: true },
);
