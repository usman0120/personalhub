import { adminAuth } from "@/lib/firebase/admin";
import { ok, route } from "@/lib/api/server";
import { audit, revokeSessions } from "@/lib/server/security";

export const runtime = "nodejs";

/** "Sign out everywhere": revokes every hub session and all Firebase refresh tokens. */
export const POST = route(["idToken"], async (req, auth) => {
  const count = await revokeSessions(auth.uid);
  await adminAuth().revokeRefreshTokens(auth.uid);
  await audit(auth.uid, "session.revoked", { scope: "all", count });
  return ok(req, { revoked: true });
});
