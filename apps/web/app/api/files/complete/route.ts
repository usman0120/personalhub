import { FieldValue } from "firebase-admin/firestore";
import { FileCompleteInput } from "@personalhub/shared";
import { fail, ok, readJson, route, userRef } from "@/lib/api/server";
import { headObject } from "@/lib/storage/r2";
import { filesCol, requireR2 } from "@/lib/server/files";

export const runtime = "nodejs";

/** Step 2 (§3.2): confirms the object exists in R2, marks the file ready and links it to the item. */
export const POST = route(
  ["idToken", "captureToken"],
  async (req, auth) => {
    requireR2();
    const { fileId } = await readJson(req, FileCompleteInput);
    const ref = filesCol(auth.uid).doc(fileId);
    const snap = await ref.get();
    if (!snap.exists) throw fail("NOT_FOUND", "Upload not found");
    const f = snap.data() as { key: string; thumbKey: string | null; itemId: string; status: string; bytes: number };
    if (f.status === "ready") return ok(req, { fileId, linked: true });
    const size = await headObject(f.key);
    if (size === null) throw fail("INVALID_INPUT", "The file did not reach storage. Try again.");
    const thumbOk = f.thumbKey ? (await headObject(f.thumbKey)) !== null : false;
    const bytes = size > 0 ? size : f.bytes; // trust R2's size when it reports one
    await ref.update({ status: "ready", bytes, ...(f.thumbKey && !thumbOk ? { thumbKey: null } : {}) });
    // The item may still be syncing from an offline-first client; it then links the file itself.
    const linked = await userRef(auth.uid).collection("items").doc(f.itemId)
      .update({ attachments: FieldValue.arrayUnion(fileId), updatedAt: FieldValue.serverTimestamp() })
      .then(() => true, () => false);
    return ok(req, { fileId, linked, bytes });
  },
  { scope: "files:upload", bucket: { name: "files", limit: 30 } },
);
