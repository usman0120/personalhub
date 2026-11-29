import { randomUUID } from "node:crypto";
import { FILE_LIMITS, FileUploadInput, fileKindOf } from "@personalhub/shared";
import { fail, ok, readJson, route } from "@/lib/api/server";
import { presign } from "@/lib/storage/r2";
import { filesCol, objectKeys, requireR2 } from "@/lib/server/files";

export const runtime = "nodejs";

/**
 * Step 1 of an upload (§3.2): records a pending file and returns presigned PUT URLs (5 min) for the
 * file and its thumbnail. The browser uploads straight to R2; nothing passes through Vercel.
 * An identical file (same SHA-256) already on this item is returned instead of uploading twice.
 */
export const POST = route(
  ["idToken", "captureToken"],
  async (req, auth) => {
    requireR2();
    const input = await readJson(req, FileUploadInput);
    const col = filesCol(auth.uid);
    const same = await col.where("sha256", "==", input.sha256).limit(5).get();
    const onItem = same.docs.find((d) => d.data().itemId === input.itemId && d.data().status === "ready");
    if (onItem) return ok(req, { fileId: onItem.id, duplicate: true });
    const count = await col.where("itemId", "==", input.itemId).count().get();
    if (count.data().count >= FILE_LIMITS.perItem) throw fail("INVALID_INPUT", `An item can hold at most ${FILE_LIMITS.perItem} files`);

    const fileId = randomUUID().replace(/-/g, "");
    const isImage = fileKindOf(input.mime) === "image";
    const { key, thumbKey } = objectKeys(auth.uid, fileId, input.mime, isImage && Boolean(input.thumbBytes));
    await col.doc(fileId).set({
      key, thumbKey, name: input.name, mime: input.mime, bytes: input.bytes, originalBytes: input.originalBytes,
      width: input.width ?? null, height: input.height ?? null, sha256: input.sha256, itemId: input.itemId,
      kind: fileKindOf(input.mime), status: "pending", createdAt: Date.now(),
    });
    return ok(req, {
      fileId,
      url: presign("PUT", key, 300),
      thumbUrl: thumbKey ? presign("PUT", thumbKey, 300) : null,
      elsewhere: same.docs.find((d) => d.data().itemId !== input.itemId)?.data().itemId ?? null,
    });
  },
  { scope: "files:upload", bucket: { name: "files", limit: 30 } },
);
