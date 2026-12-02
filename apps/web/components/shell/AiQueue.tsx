"use client";

import { useEffect } from "react";
import type { Item } from "@personalhub/shared";
import { useSettings } from "@/components/providers/HubProvider";
import { stores } from "@/lib/data/repos";
import { requestSuggestion } from "@/lib/data/itemActions";

/**
 * Smart capture queue (§6.8): items saved elsewhere (extension, share, API) wait with ai.status
 * "pending". While the app is open they're processed two at a time every 30 s, inside the normal AI
 * budget; the daily cron run picks up the rest (max 20).
 */
export function AiQueue() {
  const settings = useSettings();
  const enabled = settings.ai.enabled;
  useEffect(() => {
    if (!enabled) return;
    let busy = false;
    const tick = async () => {
      if (busy || !navigator.onLine) return;
      busy = true;
      try {
        const now = Date.now();
        const pending = (stores.items.all() as Item[])
          .filter((i) => !i.isDeleted && i.ai.status === "pending" && now - i.updatedAt > 20_000)
          .slice(0, 2);
        for (const item of pending) {
          const r = await requestSuggestion(item.id).catch(() => ({ ok: false }));
          if (!r.ok) break; // rate limited or failing: try again next tick
        }
      } finally {
        busy = false;
      }
    };
    const id = setInterval(() => void tick(), 30_000);
    // Back online: process what was captured offline without waiting for the next tick.
    const onOnline = () => setTimeout(() => void tick(), 3000);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", onOnline);
    };
  }, [enabled]);
  return null;
}
