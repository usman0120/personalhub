"use client";

import { toast } from "sonner";
import type { Item } from "@personalhub/shared";
import { semanticSearch } from "@/lib/ai/semantic";
import { stores } from "@/lib/data/repos";
import { trashItems } from "@/lib/data/itemActions";
import { shortDate } from "@/lib/ui";

/** Above this cosine similarity two captures are treated as "probably the same thing" (§6.6). */
export const DUPLICATE_THRESHOLD = 0.92;

/**
 * After a capture, warns about a likely duplicate by meaning (same-URL duplicates are already merged
 * on save). The new item is kept ("save anyway"); the toast offers Open or Remove new.
 */
export async function warnIfDuplicate(newId: string, text: string, open: (id: string) => void) {
  if (text.trim().length < 40 || !stores.embeddings.all().length) return;
  const search = () => semanticSearch(text, 3, DUPLICATE_THRESHOLD, "document");
  // Low priority: if the AI budget is momentarily used up, wait once (≤ 60 s) instead of giving up.
  const hits = await search().catch(async (e: { code?: string; retryAfter?: number }) => {
    if (e?.code !== "RATE_LIMITED") return [];
    await new Promise((r) => setTimeout(r, Math.min(60, Math.max(2, e.retryAfter ?? 20)) * 1000));
    return search().catch(() => []);
  });
  const hit = hits.find((h) => h.id !== newId);
  const existing = hit ? (stores.items.get(hit.id) as Item | undefined) : undefined;
  if (!existing || existing.isDeleted) return;
  toast(`Looks like something you saved on ${shortDate(existing.capturedAt)}`, {
    description: existing.title,
    duration: 12_000,
    action: { label: "Open", onClick: () => open(existing.id) },
    cancel: { label: "Remove new", onClick: () => void trashItems([newId]) },
  });
}
