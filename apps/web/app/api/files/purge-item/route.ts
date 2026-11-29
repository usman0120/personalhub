import { z } from "zod";
import { ok, readJson, route } from "@/lib/api/server";
import { storageDriver, r2Configured } from "@/lib/storage/r2";
import { deleteFile, filesCol } from "@/lib/server/files";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Called when an item is purged from trash: deletes every file of that item (objects + metadata). */
export const POST = route(["idToken"], async (req, auth) => {
  const { itemId } = await readJson(req, z.object({ itemId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }));
  if (storageDriver() !== "r2" || !r2Configured()) return ok(req, { deleted: 0 });
  const snap = await filesCol(auth.uid).where("itemId", "==", itemId).get();
  for (const d of snap.docs) await deleteFile(auth.uid, d.id, "purge");
  return ok(req, { deleted: snap.size });
});
