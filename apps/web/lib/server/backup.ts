import "server-only";
import { strToU8, zipSync } from "fflate";
import { FieldValue } from "firebase-admin/firestore";
import { fromAdmin } from "@/lib/firebase/admin";
import { fail, userRef } from "@/lib/api/server";
import { deleteObject, presign, r2Configured, storageDriver } from "@/lib/storage/r2";

const COLLECTIONS = ["items", "projects", "tasks", "accounts", "rules"] as const;
export const KEEP_BACKUPS = 8;

export interface BackupEntry { key: string; at: number; bytes: number; counts: Record<string, number> }

export const backupsEnabled = () => storageDriver() === "r2" && r2Configured();

/**
 * Same layout as Settings › Export (items.json … settings.json), so the existing restore reads it.
 * AI keys and capture tokens live elsewhere and are never included; provider entries keep metadata only.
 */
export async function buildBackupZip(uid: string): Promise<{ zip: Uint8Array; counts: Record<string, number> }> {
  const json = (v: unknown) => strToU8(JSON.stringify(v));
  const files: Record<string, Uint8Array> = {};
  const counts: Record<string, number> = {};
  for (const name of COLLECTIONS) {
    const snap = await userRef(uid).collection(name).get();
    const docs = snap.docs.map((d) => ({ id: d.id, ...fromAdmin<Record<string, unknown>>(d.data()) }) as Record<string, unknown>).filter((d) => d.isDeleted !== true);
    counts[name] = docs.length;
    files[`${name}.json`] = json(docs);
  }
  const user = fromAdmin<Record<string, unknown>>((await userRef(uid).get()).data() ?? {});
  const settings = (user.settings ?? {}) as Record<string, unknown> & { ai?: { providers?: Array<Record<string, unknown>> } };
  const ai = settings.ai ? { ...settings.ai, providers: (settings.ai.providers ?? []).map(({ id, type, label, baseUrl }) => ({ id, type, label, baseUrl })) } : undefined;
  files["settings.json"] = json({ ...settings, ai });
  return { zip: zipSync(files, { level: 9 }), counts };
}

/** Uploads a backup to R2 `backups/{uid}/…`, records it on the user doc and keeps the newest 8. */
export async function runBackup(uid: string, now = Date.now()): Promise<BackupEntry> {
  if (!backupsEnabled()) throw fail("FORBIDDEN", "Automatic backups need Cloudflare R2 to be configured");
  const { zip, counts } = await buildBackupZip(uid);
  const key = `backups/${uid}/${new Date(now).toISOString().replace(/[:.]/g, "-")}.zip`;
  const res = await fetch(presign("PUT", key, 120), { method: "PUT", body: zip as BodyInit, headers: { "content-type": "application/zip" } });
  if (!res.ok) throw fail("UPSTREAM_ERROR", `Backup upload failed (${res.status})`);
  const entry: BackupEntry = { key, at: now, bytes: zip.byteLength, counts };
  const ref = userRef(uid);
  const list = await ref.firestore.runTransaction(async (tx) => {
    const cur = ((await tx.get(ref)).data()?.backup?.list ?? []) as BackupEntry[];
    const next = [entry, ...cur.filter((b) => b.key !== key)].sort((a, b) => b.at - a.at);
    tx.set(ref, { backup: { lastAt: now, list: next.slice(0, KEEP_BACKUPS) }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
  await Promise.all(list.slice(KEEP_BACKUPS).map((b) => deleteObject(b.key).catch(() => {})));
  return entry;
}

export async function listBackups(uid: string): Promise<BackupEntry[]> {
  return (((await userRef(uid).get()).data()?.backup?.list ?? []) as BackupEntry[]).sort((a, b) => b.at - a.at);
}

/** Short-lived download URL for one of the owner's own backups. */
export async function backupUrl(uid: string, key: string): Promise<string> {
  const list = await listBackups(uid);
  if (!key.startsWith(`backups/${uid}/`) || !list.some((b) => b.key === key)) throw fail("NOT_FOUND", "Backup not found");
  return presign("GET", key, 300);
}
