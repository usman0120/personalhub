import { RevokeSessionsInput, type SessionInfo } from "@personalhub/shared";
import { adminAuth } from "@/lib/firebase/admin";
import { ok, readJson, route } from "@/lib/api/server";
import { audit, revokeSessions, sessionsCol, type SessionDoc } from "@/lib/server/security";

export const runtime = "nodejs";

/** Active (unrevoked, unexpired) sessions for the Security page; this device first. */
export const GET = route(["idToken"], async (req, auth) => {
  const snap = await sessionsCol().where("uid", "==", auth.uid).where("revoked", "==", false).get();
  const now = Date.now();
  const list: SessionInfo[] = snap.docs
    .map((d) => ({ id: d.id, s: d.data() as SessionDoc }))
    .filter(({ s }) => s.expiresAt.toMillis() > now)
    .map(({ id, s }) => ({
      id, current: id === auth.sid, deviceName: s.deviceName, browser: s.browser, os: s.os, city: s.city, country: s.country,
      method: s.method, mfa: s.mfa, createdAt: s.createdAt.toMillis(), lastSeenAt: s.lastSeenAt.toMillis(),
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt - a.lastSeenAt);
  return ok(req, list);
});

/** Sign out one session, all other sessions, or everywhere (also revokes Firebase refresh tokens). */
export const POST = route(["idToken"], async (req, auth) => {
  const input = await readJson(req, RevokeSessionsInput);
  let revoked: number;
  if ("sid" in input) revoked = await revokeSessions(auth.uid, { only: input.sid });
  else if (input.scope === "others") revoked = await revokeSessions(auth.uid, { keep: auth.sid });
  else {
    revoked = await revokeSessions(auth.uid);
    await adminAuth().revokeRefreshTokens(auth.uid);
  }
  await audit(auth.uid, "session.revoked", "sid" in input ? { sid: input.sid } : { scope: input.scope, count: revoked });
  return ok(req, { revoked });
});
