import { MfaCodeInput } from "@personalhub/shared";
import { ok, readJson, route } from "@/lib/api/server";
import { audit, createSession, mfaRef, revokeSessions, verifySecondFactor } from "@/lib/server/security";

export const runtime = "nodejs";

/**
 * Second factor at sign-in. A TOTP code opens a 2FA session. A recovery code (single use) also ends
 * every other session and turns 2FA off so it must be set up again (§2.2).
 */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    const input = await readJson(req, MfaCodeInput);
    const kind = await verifySecondFactor(auth.uid, input);
    if (kind === "recovery") {
      await revokeSessions(auth.uid);
      await mfaRef(auth.uid).set({ enabled: false, pendingSecret: null, recoveryHashes: [], failedCount: 0, lockedUntil: null, reenrolRequired: true });
      await audit(auth.uid, "mfa.recovery_used", {});
    } else {
      await audit(auth.uid, "mfa.verified", {});
    }
    const method = kind === "recovery" ? "recovery" : auth.provider === "google.com" ? "google" : "password";
    const { customToken } = await createSession(auth.uid, req, method, true);
    return ok(req, { customToken, reenrol: kind === "recovery" });
  },
  { firstFactor: true, bucket: { name: "mfa", limit: 10 } },
);
