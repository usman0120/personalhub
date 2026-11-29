import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { fail, userRef } from "@/lib/api/server";
import { deleteObject, r2Configured, storageDriver } from "@/lib/storage/r2";
import { audit } from "@/lib/server/security";

export const filesCol = (uid: string) => userRef(uid).collection("files");

export function requireR2() {
  if (storageDriver() !== "r2" || !r2Configured()) throw fail("FORBIDDEN", "File storage (Cloudflare R2) is not enabled on the server");
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg",
  "image/heic": "heic", "image/heif": "heif", "image/avif": "avif", "application/pdf": "pdf", "text/plain": "txt",
  "text/markdown": "md", "text/csv": "csv", "application/msword": "doc", "application/vnd.ms-excel": "xls",
  "application/vnd.ms-powerpoint": "ppt", "application/zip": "zip", "application/x-zip-compressed": "zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

/** `u/{uid}/{yyyy}/{mm}/{fileId}.{ext}` (+ `-thumb.webp`). Keys are server-chosen; never from input. */
export function objectKeys(uid: string, fileId: string, mime: string, withThumb: boolean, now = new Date()) {
  const base = `u/${uid}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${fileId}`;
  return { key: `${base}.${EXT[mime] ?? "bin"}`, thumbKey: withThumb ? `${base}-thumb.webp` : null };
}

/** Deletes a file's R2 objects and metadata and unlinks it from its item. */
export async function deleteFile(uid: string, fileId: string, reason: "user" | "purge" = "user") {
  const ref = filesCol(uid).doc(fileId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const f = snap.data() as { key: string; thumbKey: string | null; itemId: string; name: string; bytes: number };
  await deleteObject(f.key);
  if (f.thumbKey) await deleteObject(f.thumbKey);
  await ref.delete();
  if (reason === "user") {
    await userRef(uid).collection("items").doc(f.itemId).update({ attachments: FieldValue.arrayRemove(fileId) }).catch(() => {});
  }
  await audit(uid, "file.deleted", { name: f.name, bytes: f.bytes, reason });
  return true;
}
