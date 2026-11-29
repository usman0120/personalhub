import { ok, route } from "@/lib/api/server";
import { createSession, loadMfa, requireSession, type SessionMethod } from "@/lib/server/security";

export const runtime = "nodejs";

const methodOf = (provider?: string): SessionMethod =>
  provider === "google.com" ? "google" : provider === "password" ? "password" : "custom";

/**
 * After the first factor: returns a custom token for a new hub session, or `{ mfaRequired: true }`
 * when 2FA is on (then POST /api/auth/mfa/verify). An already-valid session returns `{ active: true }`.
 */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    if (auth.sid) {
      const live = await requireSession(auth.uid, auth.sid).then(() => true, () => false);
      if (live) return ok(req, { active: true });
    }
    const mfa = await loadMfa(auth.uid);
    if (mfa.enabled) return ok(req, { mfaRequired: true });
    const { customToken } = await createSession(auth.uid, req, methodOf(auth.provider), false);
    return ok(req, { customToken });
  },
  { firstFactor: true, bucket: { name: "auth", limit: 20 } },
);
