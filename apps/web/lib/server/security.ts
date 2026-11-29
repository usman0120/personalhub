import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { generateSecret, generateURI, verifySync } from "otplib";
import UAParser from "ua-parser-js";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { decryptSecret, encryptSecret, type EncryptedSecret } from "@/lib/crypto/keys";
import { fail, userRef, type AuthContext } from "@/lib/api/server";

/** Session lifetime after the last activity (§2.1). */
export const SESSION_IDLE_MS = 30 * 86_400_000;
/** Sensitive actions need a 2FA code if the last one is older than this. */
export const MFA_FRESH_MS = 15 * 60_000;
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;
const TOUCH_MS = 3_600_000;

export type SessionMethod = "google" | "password" | "recovery" | "custom";
export interface SessionDoc {
  uid: string;
  createdAt: Timestamp;
  lastSeenAt: Timestamp;
  expiresAt: Timestamp;
  revoked: boolean;
  mfa: boolean;
  lastMfaAt: Timestamp | null;
  deviceName: string;
  browser: string;
  os: string;
  city: string | null;
  country: string | null;
  ipHash: string;
  method: SessionMethod;
}

export interface MfaDoc {
  enabled: boolean;
  secret?: EncryptedSecret;
  pendingSecret?: EncryptedSecret | null;
  recoveryHashes?: string[];
  lastTimeStep?: number;
  failedCount?: number;
  lockedUntil?: Timestamp | null;
  enabledAt?: Timestamp | null;
}

export const sessionsCol = () => adminDb().collection("sessions");
export const mfaRef = (uid: string) => adminDb().collection("private").doc(uid).collection("mfa").doc("totp");
const pepper = () => process.env.CAPTURE_TOKEN_PEPPER ?? "";
const sha = (v: string) => createHash("sha256").update(v).digest("hex");

/** Audit trail in users/{uid}/audit (server-written, read-only in rules). */
export async function audit(uid: string, type: string, meta: Record<string, unknown> = {}) {
  await userRef(uid).collection("audit").add({ type, meta, createdAt: FieldValue.serverTimestamp() }).catch((e) => {
    console.error("audit write failed", (e as Error).message);
  });
}

/** Security alert: recorded in the audit log and pushed to every device (always on, ignores quiet hours). */
export async function securityAlert(uid: string, title: string, body: string, link = "/settings/security") {
  await audit(uid, "alert", { title, body, link });
  const { pushToOwner } = await import("@/lib/server/notify");
  await pushToOwner(uid, { title, body, link, tag: "security" }, { security: true }).catch((e) => console.error("security push failed", (e as Error).message));
}

/** Browser/OS/location from request headers. Only a peppered hash of the IP is kept. */
export function deviceInfo(req: Request) {
  const ua = new UAParser(req.headers.get("user-agent") ?? "").getResult();
  const browser = ua.browser.name ?? "Browser";
  const os = [ua.os.name, ua.os.version && ua.os.name !== "Windows" ? ua.os.version : null].filter(Boolean).join(" ") || "Unknown OS";
  const dec = (v: string | null) => {
    if (!v) return null;
    try {
      return decodeURIComponent(v).slice(0, 80);
    } catch {
      return v.slice(0, 80);
    }
  };
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim();
  return {
    deviceName: `${browser} · ${ua.os.name ?? "Unknown OS"}`,
    browser,
    os,
    city: dec(req.headers.get("x-vercel-ip-city")),
    country: dec(req.headers.get("x-vercel-ip-country")),
    ipHash: ip ? sha(`${pepper()}ip:${ip}`).slice(0, 32) : "",
  };
}

/** Creates a session record and a custom token whose claims bind this device to it (§2.1). */
export async function createSession(uid: string, req: Request, method: SessionMethod, mfa: boolean) {
  const sid = randomUUID();
  const now = Date.now();
  const info = deviceInfo(req);
  const doc: SessionDoc = {
    uid,
    createdAt: Timestamp.fromMillis(now),
    lastSeenAt: Timestamp.fromMillis(now),
    expiresAt: Timestamp.fromMillis(now + SESSION_IDLE_MS),
    revoked: false,
    mfa,
    lastMfaAt: mfa ? Timestamp.fromMillis(now) : null,
    ...info,
    method,
  };
  await sessionsCol().doc(sid).set(doc);
  const customToken = await adminAuth().createCustomToken(uid, { sid, mfa });
  await audit(uid, "session.created", { sid, method, mfa, device: info.deviceName, city: info.city, country: info.country });
  const where = [info.city, info.country].filter(Boolean).join(", ");
  await securityAlert(uid, "New sign-in", `${info.deviceName}${where ? ` · ${where}` : ""}. Not you? Review sessions.`);
  return { sid, customToken };
}

/** Throws unless the session exists, belongs to uid, is unrevoked and unexpired. Extends it (hourly). */
export async function requireSession(uid: string, sid: string | undefined): Promise<SessionDoc> {
  if (!sid) throw fail("MFA_REQUIRED", "This device needs to finish signing in");
  const ref = sessionsCol().doc(sid);
  const snap = await ref.get();
  const s = snap.data() as SessionDoc | undefined;
  if (!s || s.uid !== uid || s.revoked || s.expiresAt.toMillis() <= Date.now()) {
    throw fail("UNAUTHENTICATED", "This device was signed out. Sign in again.", { session: "ended" });
  }
  if (Date.now() - s.lastSeenAt.toMillis() > TOUCH_MS) {
    void ref.update({ lastSeenAt: FieldValue.serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + SESSION_IDLE_MS) }).catch(() => {});
  }
  return s;
}

export async function loadMfa(uid: string): Promise<MfaDoc> {
  const snap = await mfaRef(uid).get();
  return (snap.data() as MfaDoc | undefined) ?? { enabled: false };
}

/** Throws MFA_REQUIRED (stepUp) when 2FA is on and this session's last code is older than 15 min. */
export async function requireRecentMfa(auth: AuthContext) {
  if (auth.mode !== "idToken") return;
  const mfa = await loadMfa(auth.uid);
  if (!mfa.enabled) return;
  const last = auth.session?.lastMfaAt?.toMillis() ?? 0;
  if (Date.now() - last > MFA_FRESH_MS) throw fail("MFA_REQUIRED", "Enter a code from your authenticator app to continue", { stepUp: true });
}

// ── TOTP + recovery codes ─────────────────────────────────────────────────────────────────

export const newTotpSecret = () => generateSecret();
export const otpauthUri = (secret: string, label: string) =>
  generateURI({ issuer: process.env.MFA_ISSUER || "PersonalHub", label, secret });

/** RFC 6238, 30 s step, ±1 step. Returns the matched time step, or null. Rejects replays (≤ lastStep). */
export function checkTotp(secret: string, code: string, lastStep = 0): number | null {
  const token = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(token)) return null;
  const r = verifySync({ secret, token, epochTolerance: 30, afterTimeStep: lastStep || undefined }) as { valid: boolean; timeStep?: number };
  return r.valid ? (r.timeStep ?? 1) : null;
}

const RC_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function generateRecoveryCodes(n = 10): string[] {
  return Array.from({ length: n }, () => {
    const b = randomBytes(10);
    const s = Array.from(b, (x) => RC_ALPHABET[x % RC_ALPHABET.length]).join("");
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
}
export const hashRecoveryCode = (code: string) => sha(`${pepper()}rc:${code.trim().toLowerCase().replace(/[^a-z0-9]/g, "")}`);

/**
 * Verifies a TOTP or recovery code against the enrolled secret with lockout (5 wrong → 15 min).
 * A used recovery code is removed. Returns which kind matched.
 */
export async function verifySecondFactor(uid: string, input: { code?: string; recoveryCode?: string }): Promise<"totp" | "recovery"> {
  const ref = mfaRef(uid);
  const outcome = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const m = (snap.data() as MfaDoc | undefined) ?? { enabled: false };
    if (!m.enabled || !m.secret) return { error: fail("INVALID_INPUT", "Two-factor authentication is not turned on") };
    const locked = m.lockedUntil?.toMillis() ?? 0;
    if (locked > Date.now()) {
      const retryAfter = Math.ceil((locked - Date.now()) / 1000);
      return { error: fail("RATE_LIMITED", `Too many wrong codes. Try again in ${Math.ceil(retryAfter / 60)} min`, { retryAfter }) };
    }
    if (input.recoveryCode) {
      const h = hashRecoveryCode(input.recoveryCode);
      if (m.recoveryHashes?.includes(h)) {
        tx.update(ref, { recoveryHashes: m.recoveryHashes.filter((x) => x !== h), failedCount: 0, lockedUntil: null });
        return { kind: "recovery" as const };
      }
    } else if (input.code) {
      const step = checkTotp(decryptSecret(m.secret), input.code, m.lastTimeStep ?? 0);
      if (step) {
        tx.update(ref, { lastTimeStep: step, failedCount: 0, lockedUntil: null });
        return { kind: "totp" as const };
      }
    }
    const fails = (m.failedCount ?? 0) + 1;
    const lock = fails >= MAX_FAILS;
    tx.update(ref, { failedCount: lock ? 0 : fails, lockedUntil: lock ? Timestamp.fromMillis(Date.now() + LOCK_MS) : null });
    return { error: fail("INVALID_INPUT", lock ? "Too many wrong codes. Locked for 15 minutes." : "That code is not valid"), locked: lock };
  });
  if ("error" in outcome) {
    if (outcome.locked) {
      await audit(uid, "mfa.locked", {});
      await securityAlert(uid, "Several wrong 2FA codes", "Two-factor sign-in is locked for 15 minutes.");
    } else if (outcome.error?.code === "INVALID_INPUT" && outcome.error.message === "That code is not valid") {
      await audit(uid, "mfa.failed", {});
    }
    throw outcome.error;
  }
  return outcome.kind;
}

/** Marks sessions revoked. `keep` is excluded (e.g. the current device). Returns how many were revoked. */
export async function revokeSessions(uid: string, opts: { keep?: string; only?: string } = {}): Promise<number> {
  const q = opts.only ? [await sessionsCol().doc(opts.only).get()] : (await sessionsCol().where("uid", "==", uid).where("revoked", "==", false).get()).docs;
  const targets = q.filter((d) => d.exists && (d.data() as SessionDoc).uid === uid && d.id !== opts.keep && !(d.data() as SessionDoc).revoked);
  await Promise.all(targets.map((d) => d.ref.update({ revoked: true, revokedAt: FieldValue.serverTimestamp() })));
  return targets.length;
}

export { encryptSecret };
