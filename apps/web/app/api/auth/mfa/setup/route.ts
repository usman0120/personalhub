import { toDataURL } from "qrcode";
import { FieldValue } from "firebase-admin/firestore";
import { fail, ok, route } from "@/lib/api/server";
import { encryptSecret } from "@/lib/crypto/keys";
import { loadMfa, mfaRef, newTotpSecret, otpauthUri } from "@/lib/server/security";

export const runtime = "nodejs";

/** Starts enrolment: a new secret is stored encrypted as pending; the QR code and key are returned once. */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    const mfa = await loadMfa(auth.uid);
    if (mfa.enabled) throw fail("INVALID_INPUT", "Two-factor authentication is already on");
    const secret = newTotpSecret();
    await mfaRef(auth.uid).set({ enabled: false, pendingSecret: encryptSecret(secret), pendingAt: FieldValue.serverTimestamp() }, { merge: true });
    const uri = otpauthUri(secret, auth.email ?? "owner");
    return ok(req, { secret, uri, qr: await toDataURL(uri, { margin: 1, width: 220 }) });
  },
  { bucket: { name: "mfa", limit: 10 } },
);
