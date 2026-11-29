import { FILE_LIMITS } from "@personalhub/shared";
import { ok, route } from "@/lib/api/server";
import { r2Configured, storageDriver } from "@/lib/storage/r2";
import { filesCol } from "@/lib/server/files";

export const runtime = "nodejs";

/**
 * Storage used by ready files against the 10 GB free tier. Summed in code from a projection of two
 * fields: a filtered sum() aggregate needs a composite index in production Firestore, and personal
 * scale (hundreds of files) makes this one cheap read.
 */
export const GET = route(["idToken"], async (req, auth) => {
  const snap = await filesCol(auth.uid).where("status", "==", "ready").select("bytes", "originalBytes").get();
  let bytes = 0;
  let originalBytes = 0;
  for (const d of snap.docs) {
    bytes += Number(d.get("bytes")) || 0;
    originalBytes += Number(d.get("originalBytes")) || 0;
  }
  return ok(req, {
    driver: storageDriver(),
    configured: r2Configured(),
    files: snap.size,
    bytes,
    savedBytes: Math.max(0, originalBytes - bytes),
    limitBytes: FILE_LIMITS.freeTierBytes,
  });
});
