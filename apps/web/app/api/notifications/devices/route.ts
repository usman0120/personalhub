import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { ok, readJson, route } from "@/lib/api/server";
import { deviceId, devicesCol } from "@/lib/server/notify";
import { audit } from "@/lib/server/security";

export const runtime = "nodejs";

const RegisterInput = z.object({
  token: z.string().min(20).max(4096),
  name: z.string().min(1).max(60),
  platform: z.string().max(40),
});

/** Registers (or refreshes) this device's FCM token in users/{uid}/devices/{sha(token)}. */
export const POST = route(["idToken"], async (req, auth) => {
  const input = await readJson(req, RegisterInput);
  const id = deviceId(input.token);
  const ref = devicesCol(auth.uid).doc(id);
  const exists = (await ref.get()).exists;
  await ref.set(
    {
      token: input.token, platform: input.platform, lastSeenAt: FieldValue.serverTimestamp(),
      ...(exists ? {} : { name: input.name, createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true },
  );
  if (!exists) await audit(auth.uid, "device.added", { name: input.name });
  return ok(req, { id });
});
