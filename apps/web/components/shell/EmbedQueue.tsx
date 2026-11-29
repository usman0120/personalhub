"use client";

import { useEffect } from "react";
import type { Item } from "@personalhub/shared";
import { useSettings } from "@/components/providers/HubProvider";
import { api, ClientApiError } from "@/lib/api/client";
import { stores } from "@/lib/data/repos";

/**
 * Keeps semantic memory current while the app is open (§6.3): every minute, up to 20 items that have
 * no vector (or changed since) are sent for embedding. The server hash-checks, so unchanged text costs
 * no AI call. Items in areas with AI off are never sent.
 */
export function EmbedQueue() {
  const settings = useSettings();
  const enabled = settings.ai.enabled;
  const allowed = settings.areas.filter((a) => a.aiAllowed).map((a) => a.id).join(",");
  useEffect(() => {
    if (!enabled) return;
    const ok = new Set(allowed.split(","));
    let stopped = false;
    const tick = async () => {
      if (stopped || !navigator.onLine || !stores.embeddings.loaded || !stores.items.loaded) return;
      const vectors = new Map(stores.embeddings.all().map((e) => [e.id, e.updatedAt]));
      const due = (stores.items.all() as Item[])
        .filter((i) => !i.isDeleted && (!i.areaId || ok.has(i.areaId)))
        .filter((i) => {
          const at = vectors.get(i.id);
          return at === undefined || i.updatedAt - at > 60_000;
        })
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 20);
      if (!due.length) return;
      try {
        await api("/api/ai/embed", { body: { itemIds: due.map((i) => i.id) } });
      } catch (e) {
        // No embedding model available (e.g. only Groq): stop for this session instead of retrying.
        if (e instanceof ClientApiError && (e.code === "AI_NOT_CONFIGURED" || e.code === "FORBIDDEN")) stopped = true;
      }
    };
    const first = setTimeout(() => void tick(), 15_000);
    const id = setInterval(() => void tick(), 60_000);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearInterval(id);
    };
  }, [enabled, allowed]);
  return null;
}
