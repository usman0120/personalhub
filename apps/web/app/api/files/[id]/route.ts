import { fail, ok, route } from "@/lib/api/server";
import { presign } from "@/lib/storage/r2";
import { deleteFile, filesCol, requireR2 } from "@/lib/server/files";

export const runtime = "nodejs";

const validId = (id?: string) => {
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw fail("INVALID_INPUT", "Invalid file id");
  return id;
};

/** GET /api/files/{id}?variant=thumb|full → presigned GET valid for 10 minutes. */
export const GET = route(["idToken"], async (req, auth, params) => {
  requireR2();
  const snap = await filesCol(auth.uid).doc(validId(params.id)).get();
  if (!snap.exists) throw fail("NOT_FOUND", "File not found");
  const f = snap.data() as { key: string; thumbKey: string | null; status: string; name: string };
  if (f.status !== "ready") throw fail("NOT_FOUND", "File is still uploading");
  const thumb = req.nextUrl.searchParams.get("variant") === "thumb" && f.thumbKey;
  return ok(req, { url: presign("GET", thumb ? f.thumbKey! : f.key, 600), expiresIn: 600 });
});

/** Deletes the R2 objects and metadata, and unlinks the file from its item. */
export const DELETE = route(["idToken"], async (req, auth, params) => {
  requireR2();
  const deleted = await deleteFile(auth.uid, validId(params.id));
  if (!deleted) throw fail("NOT_FOUND", "File not found");
  return ok(req, { deleted: true });
});
