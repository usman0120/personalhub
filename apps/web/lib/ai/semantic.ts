"use client";

import { rrfMerge, topK } from "@personalhub/shared";
import { api } from "@/lib/api/client";
import { stores } from "@/lib/data/repos";

const queryCache = new Map<string, number[]>();

/** Embeds a query (cached per session) and ranks stored item vectors on the client (§6.3). */
export async function semanticSearch(text: string, k = 12, min = 0.25, kind: "query" | "document" = "query"): Promise<Array<{ id: string; score: number }>> {
  const rows = stores.embeddings.all();
  if (!rows.length || !text.trim()) return [];
  const key = `${kind}:${text.trim().toLowerCase().slice(0, 500)}`;
  let vector = queryCache.get(key);
  if (!vector) {
    vector = (await api<{ vector: number[] }>("/api/ai/embed-query", { body: { text: text.trim().slice(0, 2000), kind } })).vector;
    queryCache.set(key, vector);
  }
  const live = new Set(stores.items.all().filter((i) => !i.isDeleted).map((i) => i.id));
  return topK(vector, rows.filter((r) => live.has(r.id)), k, { min });
}

/** Hybrid retrieval for the Assistant: keyword + semantic, fused by reciprocal rank (top 12). */
export async function hybridContext(keywordIds: string[], text: string, k = 12): Promise<string[]> {
  const semantic = await semanticSearch(text, k).catch(() => []);
  return rrfMerge([keywordIds.slice(0, k), semantic.map((s) => s.id)], k);
}

/** Items most similar to an item (§6.6 "Related in your hub"). */
export function relatedTo(itemId: string, k = 3, min = 0.55) {
  const self = stores.embeddings.get(itemId);
  if (!self) return [];
  const live = new Set(stores.items.all().filter((i) => !i.isDeleted).map((i) => i.id));
  return topK(self.vector, stores.embeddings.all().filter((r) => live.has(r.id)), k, { exclude: itemId, min });
}
