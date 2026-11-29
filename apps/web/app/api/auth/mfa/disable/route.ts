import { MfaCodeInput } from "@personalhub/shared";
import { ok, readJson, route } from "@/lib/api/server";
import { audit, mfaRef, securityAlert, verifySecondFactor } from "@/lib/server/security";

export const runtime = "nodejs";

/** Turns 2FA off. Always needs a current code (or a recovery code). */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    const input = await readJson(req, MfaCodeInput);
    await verifySecondFactor(auth.uid, input);
    await mfaRef(auth.uid).set({ enabled: false, pendingSecret: null, recoveryHashes: [], failedCount: 0, lockedUntil: null, reenrolRequired: false });
    await audit(auth.uid, "mfa.disabled", {});
    await securityAlert(auth.uid, "Two-factor authentication turned off", "Your password or Google sign-in alone now opens the hub.");
    return ok(req, { enabled: false });
  },
  { bucket: { name: "mfa", limit: 10 } },
);
