import { z } from "zod";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { decryptSecret } from "@/lib/crypto/keys";
import {
  audit, checkTotp, generateRecoveryCodes, hashRecoveryCode, loadMfa, mfaRef, revokeSessions, sessionsCol,
} from "@/lib/server/security";

export const runtime = "nodejs";

/**
 * Confirms enrolment with one code. Returns 10 recovery codes once (only hashes are stored), marks this
 * session as 2FA-verified and signs out every other (first-factor-only) session.
 */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    const { code } = await readJson(req, z.object({ code: z.string().max(12) }));
    const mfa = await loadMfa(auth.uid);
    if (mfa.enabled) throw fail("INVALID_INPUT", "Two-factor authentication is already on");
    if (!mfa.pendingSecret) throw fail("INVALID_INPUT", "Start setup again");
    const step = checkTotp(decryptSecret(mfa.pendingSecret), code);
    if (!step) throw fail("INVALID_INPUT", "That code is not valid. Check the time on your phone and try again.");
    const codes = generateRecoveryCodes();
    await mfaRef(auth.uid).set({
      enabled: true,
      secret: mfa.pendingSecret,
      pendingSecret: null,
      recoveryHashes: codes.map(hashRecoveryCode),
      lastTimeStep: step,
      failedCount: 0,
      lockedUntil: null,
      reenrolRequired: false,
      enabledAt: FieldValue.serverTimestamp(),
    });
    await sessionsCol().doc(auth.sid!).update({ mfa: true, lastMfaAt: Timestamp.now() });
    const revoked = await revokeSessions(auth.uid, { keep: auth.sid });
    await audit(auth.uid, "mfa.enabled", { otherSessionsRevoked: revoked });
    return ok(req, { recoveryCodes: codes });
  },
  { bucket: { name: "mfa", limit: 10 } },
);
