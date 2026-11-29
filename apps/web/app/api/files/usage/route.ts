import { AggregateField } from "firebase-admin/firestore";
import { FILE_LIMITS } from "@personalhub/shared";
import { ok, route } from "@/lib/api/server";
import { r2Configured, storageDriver } from "@/lib/storage/r2";
import { filesCol } from "@/lib/server/files";

export const runtime = "nodejs";

/** Storage used by ready files (one aggregate query) against the 10 GB free tier. */
export const GET = route(["idToken"], async (req, auth) => {
  const agg = await filesCol(auth.uid)
    .where("status", "==", "ready")
    .aggregate({ bytes: AggregateField.sum("bytes"), originalBytes: AggregateField.sum("originalBytes"), files: AggregateField.count() })
    .get();
  const d = agg.data();
  return ok(req, {
    driver: storageDriver(),
    configured: r2Configured(),
    files: d.files,
    bytes: d.bytes ?? 0,
    savedBytes: Math.max(0, (d.originalBytes ?? 0) - (d.bytes ?? 0)),
    limitBytes: FILE_LIMITS.freeTierBytes,
  });
});
