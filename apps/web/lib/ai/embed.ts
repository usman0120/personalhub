import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import type { Item, Settings } from "@personalhub/shared";
import { fail, userRef } from "@/lib/api/server";
import { contentHash } from "./content";
import { checkAiBudget, recordUsage, resolveTask } from "./run";
import { stripAiNotes } from "./suggest";

export const embeddingsCol = (uid: string) => userRef(uid).collection("embeddings");

/** What an item "means" for search: title, description, the user's note, key points and image text. */
export function embedText(item: Item): string {
  const aiNotes = item.note.includes("## AI notes") ? item.note.slice(item.note.indexOf("## AI notes")) : "";
  return [
    item.title,
    item.description,
    item.tags.length ? `Tags: ${item.tags.join(", ")}` : "",
    stripAiNotes(item.note).slice(0, 2000),
    aiNotes.slice(0, 800),
    item.image?.ocrText?.slice(0, 1500),
    item.domain ? `Site: ${item.domain}` : "",
  ].filter(Boolean).join("\n").slice(0, 6000);
}

const aiAllowed = (settings: Settings, item: Item) => settings.areas.find((a) => a.id === item.areaId)?.aiAllowed ?? true;

/**
 * Embeds items whose text changed since their stored vector (hash check, §6.3). Items in areas with
 * AI off are never sent, and any stored vector for them is deleted. One AI request per batch.
 */
export async function embedItems(uid: string, settings: Settings, items: Item[]): Promise<{ embedded: number; skipped: number; removed: number }> {
  const col = embeddingsCol(uid);
  const blocked = items.filter((i) => i.isDeleted || !aiAllowed(settings, i));
  await Promise.all(blocked.map((i) => col.doc(i.id).delete().catch(() => {})));
  const candidates = items.filter((i) => !i.isDeleted && aiAllowed(settings, i)).slice(0, 20);
  if (!candidates.length) return { embedded: 0, skipped: 0, removed: blocked.length };

  const existing = await col.firestore.getAll(...candidates.map((i) => col.doc(i.id)));
  const todo = candidates
    .map((item, idx) => ({ item, text: embedText(item), old: existing[idx]?.data()?.sourceHash as string | undefined }))
    .map((x) => ({ ...x, hash: contentHash(x.text) }))
    .filter((x) => x.hash !== x.old && x.text.trim());
  if (!todo.length) return { embedded: 0, skipped: candidates.length, removed: blocked.length };

  await checkAiBudget(uid, settings);
  const { provider, model } = await resolveTask(uid, settings, "embed");
  if (!provider.embed) throw fail("AI_NOT_CONFIGURED", "This provider can't create embeddings; add a Gemini key for semantic search");
  const started = Date.now();
  const { vectors, usage } = await provider.embed(todo.map((t) => t.text), model, "document");
  const batch = col.firestore.batch();
  todo.forEach((t, i) => batch.set(col.doc(t.item.id), { vector: vectors[i], model, sourceHash: t.hash, updatedAt: FieldValue.serverTimestamp() }));
  await batch.commit();
  await recordUsage(uid, "embed", provider.id, usage, Date.now() - started);
  return { embedded: todo.length, skipped: candidates.length - todo.length, removed: blocked.length };
}

/** Query vector for semantic search / Assistant retrieval. */
export async function embedQuery(uid: string, settings: Settings, text: string, kind: "query" | "document" = "query"): Promise<number[]> {
  await checkAiBudget(uid, settings);
  const { provider, model } = await resolveTask(uid, settings, "embed");
  if (!provider.embed) throw fail("AI_NOT_CONFIGURED", "This provider can't create embeddings");
  const started = Date.now();
  const { vectors, usage } = await provider.embed([text.slice(0, 2000)], model, kind);
  await recordUsage(uid, "embed", provider.id, usage, Date.now() - started);
  return vectors[0]!;
}
