import { Timestamp } from "firebase-admin/firestore";
import { MfaStepUpInput } from "@personalhub/shared";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { audit, loadMfa, MFA_FRESH_MS, sessionsCol, verifySecondFactor } from "@/lib/server/security";

export const runtime = "nodejs";

/**
 * Re-verification for sensitive actions. Without a code: succeeds if 2FA is off or the last code on
 * this session is under 15 min old, else MFA_REQUIRED (stepUp). With a code: verifies and refreshes it.
 */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    const { code, purpose } = await readJson(req, MfaStepUpInput);
    const mfa = await loadMfa(auth.uid);
    const done = async () => {
      if (purpose === "export") await audit(auth.uid, "data.exported", {});
      return ok(req, { fresh: true });
    };
    if (!mfa.enabled) return done();
    const last = auth.session?.lastMfaAt?.toMillis() ?? 0;
    if (!code) {
      if (Date.now() - last <= MFA_FRESH_MS) return done();
      throw fail("MFA_REQUIRED", "Enter a code from your authenticator app to continue", { stepUp: true });
    }
    await verifySecondFactor(auth.uid, { code });
    await sessionsCol().doc(auth.sid!).update({ lastMfaAt: Timestamp.now(), mfa: true });
    await audit(auth.uid, "mfa.stepup", {});
    return ok(req, { fresh: true });
  },
  { bucket: { name: "mfa", limit: 10 } },
);
