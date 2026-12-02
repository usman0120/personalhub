"use client";

import type { Item } from "@personalhub/shared";
import { FILE_LIMITS, FILE_MIME_ALLOW } from "@personalhub/shared";
import { api, ClientApiError } from "@/lib/api/client";
import { stores, updateItem } from "@/lib/data/repos";
import { prepareFile, type Prepared } from "@personalhub/shared/files";
import { toast } from "sonner";
import { enqueueUpload, listUploads, markAttempt, removeUpload, UploadQueuedError } from "@/lib/offline/outbox";

export { UploadQueuedError };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (p: Prepared) => void; reject: (e: Error) => void }>();

/** Compresses in a Web Worker when available (OffscreenCanvas), else on the main thread. */
function prepare(file: File, original: boolean): Promise<Prepared> {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return prepareFile(file, { original });
  if (!worker) {
    worker = new Worker(new URL("./compress.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; prepared?: Prepared; error?: string }>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.ok) p?.resolve(e.data.prepared!);
      else p?.reject(new Error(e.data.error));
    };
  }
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, file, original });
  });
}

export interface UploadResult {
  fileId: string;
  bytes: number;
  originalBytes: number;
  duplicate: boolean;
  /** Another item already holds an identical file. */
  elsewhere: string | null;
  result: Prepared["result"];
  width?: number;
  height?: number;
  mime: string;
}

/** Guesses a type for files the OS reports without one (common for .md on Windows). */
function mimeOf(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return ({ md: "text/markdown", txt: "text/plain", csv: "text/csv", pdf: "application/pdf", heic: "image/heic" } as Record<string, string>)[ext ?? ""] ?? "";
}

export function checkFile(file: File): string | null {
  const mime = mimeOf(file);
  if (!(FILE_MIME_ALLOW as readonly string[]).includes(mime)) return `${file.name}: this file type isn't allowed`;
  if (file.size > FILE_LIMITS.maxBytes) return `${file.name} is larger than 25 MB`;
  return null;
}

async function put(url: string, body: Blob, type: string) {
  const res = await fetch(url, { method: "PUT", body, headers: { "content-type": type } }).catch(() => null);
  if (!res?.ok) throw new ClientApiError("UPSTREAM_ERROR", `Upload to storage failed${res ? ` (${res.status})` : ""}`);
}

/**
 * §3.2 upload flow: compress (worker) → SHA-256 → presigned PUTs straight to R2 → server verifies and
 * links the file to the item.
 */
export async function uploadFile(file: File, itemId: string, opts: { original?: boolean } = {}): Promise<UploadResult> {
  const problem = checkFile(file);
  if (problem) throw new ClientApiError("INVALID_INPUT", problem);
  // Offline: keep the file in the outbox (IndexedDB) and upload it on reconnect (flushUploadOutbox).
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueUpload(file, itemId, Boolean(opts.original));
    throw new UploadQueuedError();
  }
  try {
    return await uploadNow(file, itemId, opts);
  } catch (e) {
    if (e instanceof ClientApiError && e.code === "NETWORK") {
      await enqueueUpload(file, itemId, Boolean(opts.original));
      throw new UploadQueuedError();
    }
    throw e;
  }
}

let flushing = false;
/** Uploads queued files one at a time. Failures retry on the next run; after 5 attempts a file is kept and reported. */
export async function flushUploadOutbox(): Promise<void> {
  if (flushing || typeof navigator === "undefined" || !navigator.onLine) return;
  flushing = true;
  try {
    for (const q of await listUploads()) {
      if (q.failed) continue;
      if (!navigator.onLine) break;
      const file = new File([q.blob], q.name, { type: q.type });
      try {
        const r = await uploadNow(file, q.itemId, { original: q.original });
        const item = stores.items.get(q.itemId) as Item | undefined;
        if (item?.kind === "image" && item.image && !item.image.fileId) {
          await updateItem(q.itemId, { image: { ...item.image, fileId: r.fileId, width: r.width ?? item.image.width, height: r.height ?? item.image.height, mime: r.mime, bytes: r.bytes } }).catch(() => {});
        }
        await removeUpload(q.id);
        toast.success(`${q.name} uploaded`);
      } catch (e) {
        if (e instanceof ClientApiError && e.code === "NETWORK") break;
        const next = await markAttempt(q.id);
        if (next?.failed) toast.error(`${q.name} could not be uploaded (kept on this device): ${e instanceof Error ? e.message : "unknown error"}`);
      }
    }
  } finally {
    flushing = false;
  }
}

async function uploadNow(file: File, itemId: string, opts: { original?: boolean }): Promise<UploadResult> {
  const typed = file.type ? file : new File([file], file.name, { type: mimeOf(file) });
  const p = await prepare(typed, Boolean(opts.original));
  const start = await api<{ fileId: string; duplicate?: boolean; url?: string; thumbUrl?: string | null; elsewhere?: string | null }>("/api/files/upload-url", {
    body: {
      itemId, name: p.name.slice(0, 200), mime: p.mime, bytes: p.blob.size, originalBytes: p.originalBytes, sha256: p.sha256,
      ...(p.width ? { width: p.width, height: p.height } : {}),
      ...(p.thumb ? { thumbBytes: p.thumb.size } : {}),
    },
  });
  const base = {
    fileId: start.fileId, bytes: p.blob.size, originalBytes: p.originalBytes, elsewhere: start.elsewhere ?? null, result: p.result,
    width: p.width, height: p.height, mime: p.mime,
  };
  if (start.duplicate) return remember({ ...base, duplicate: true });
  await put(start.url!, p.blob, p.mime);
  if (start.thumbUrl && p.thumb) await put(start.thumbUrl, p.thumb, "image/webp").catch(() => {});
  const done = await api<{ linked: boolean }>("/api/files/complete", { body: { fileId: start.fileId } });
  if (!done.linked) {
    const item = stores.items.get(itemId) as Item | undefined;
    await updateItem(itemId, { attachments: [...new Set([...(item?.attachments ?? []), start.fileId])] });
  }
  return remember({ ...base, duplicate: false });
}
function remember(r: UploadResult): UploadResult {
  lastUploads.set(r.fileId, r);
  return r;
}

const lastUploads = new Map<string, UploadResult>();
/** Dimensions/type of a file uploaded in this session (for image items). */
export const uploadedMeta = (fileId: string) => lastUploads.get(fileId);

export const formatBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`;

/** "Saved 1.2 MB (64%)" or null when nothing was saved. */
export function savedLabel(r: { bytes: number; originalBytes: number }): string | null {
  const saved = r.originalBytes - r.bytes;
  if (saved <= 0) return null;
  return `Saved ${formatBytes(saved)} (${Math.round((saved / r.originalBytes) * 100)}%)`;
}

// Presigned GET URLs are valid 10 min; cache them for 8 min per session.
const urlCache = new Map<string, { url: string; until: number }>();
export async function fileUrl(fileId: string, variant: "thumb" | "full"): Promise<string> {
  const k = `${fileId}:${variant}`;
  const hit = urlCache.get(k);
  if (hit && hit.until > Date.now()) return hit.url;
  const { url } = await api<{ url: string }>(`/api/files/${fileId}?variant=${variant}`);
  urlCache.set(k, { url, until: Date.now() + 8 * 60_000 });
  return url;
}
