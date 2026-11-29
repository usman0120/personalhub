import { z } from "zod";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { devicesCol } from "@/lib/server/notify";
import { audit } from "@/lib/server/security";

export const runtime = "nodejs";

const ref = (uid: string, id?: string) => {
  if (!id || !/^[0-9a-f]{32}$/.test(id)) throw fail("INVALID_INPUT", "Invalid device id");
  return devicesCol(uid).doc(id);
};

/** Rename a device. */
export const PATCH = route(["idToken"], async (req, auth, params) => {
  const { name } = await readJson(req, z.object({ name: z.string().min(1).max(60) }));
  const r = ref(auth.uid, params.id);
  if (!(await r.get()).exists) throw fail("NOT_FOUND", "Device not found");
  await r.update({ name });
  return ok(req, { name });
});

/** Remove a device: it stops receiving notifications. */
export const DELETE = route(["idToken"], async (req, auth, params) => {
  const r = ref(auth.uid, params.id);
  const snap = await r.get();
  if (!snap.exists) throw fail("NOT_FOUND", "Device not found");
  await r.delete();
  await audit(auth.uid, "device.removed", { name: snap.data()?.name });
  return ok(req, { deleted: true });
});
