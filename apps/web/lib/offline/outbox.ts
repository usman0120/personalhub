import { createStore, del, entries, set, update, type UseStore } from "idb-keyval";

/** A file attached while offline, waiting for the network (its item already exists in Firestore's queue). */
export interface QueuedUpload {
  id: string;
  itemId: string;
  blob: Blob;
  name: string;
  type: string;
  original: boolean;
  queuedAt: number;
  attempts: number;
  /** Set after MAX_UPLOAD_ATTEMPTS: kept (never dropped silently) and reported to the user. */
  failed?: boolean;
}

export const MAX_UPLOAD_ATTEMPTS = 5;

/** Thrown by uploadFile when the file was stored for later instead of uploaded. */
export class UploadQueuedError extends Error {
  constructor() {
    super("Saved offline — the file will upload when you're back online");
    this.name = "UploadQueuedError";
  }
}

let idb: UseStore | null = null;
const store = () => (idb ??= createStore("personalhub-outbox", "uploads"));

export async function enqueueUpload(file: File, itemId: string, original: boolean): Promise<void> {
  const id = crypto.randomUUID();
  const q: QueuedUpload = { id, itemId, blob: file, name: file.name, type: file.type, original, queuedAt: Date.now(), attempts: 0 };
  await set(id, q, store());
}

export async function listUploads(): Promise<QueuedUpload[]> {
  const all = await entries<string, QueuedUpload>(store());
  return all.map(([, v]) => v).sort((a, b) => a.queuedAt - b.queuedAt);
}

export const removeUpload = (id: string) => del(id, store());

export async function markAttempt(id: string): Promise<QueuedUpload | undefined> {
  let out: QueuedUpload | undefined;
  await update<QueuedUpload>(id, (v) => {
    if (!v) return v as never;
    out = { ...v, attempts: v.attempts + 1, failed: v.attempts + 1 >= MAX_UPLOAD_ATTEMPTS };
    return out;
  }, store());
  return out;
}
