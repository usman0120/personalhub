"use client";

import { useEffect } from "react";
import { api } from "@/lib/api/client";
import { flushUploadOutbox } from "@/lib/files/upload";
import { stores } from "@/lib/data/repos";
import { selectUnfurlSweep } from "@/lib/offline/sweep";

/**
 * Reconnect work that Firestore does not do for us: unfurl links captured offline (max 10 per sweep,
 * one at a time) and upload files queued in the outbox. Runs on `online` and once after mount.
 */
export function OfflineSync() {
  useEffect(() => {
    let running = false;
    let stopped = false;
    const run = async () => {
      if (running || stopped || !navigator.onLine) return;
      running = true;
      try {
        for (const item of selectUnfurlSweep(stores.items.all())) {
          if (stopped || !navigator.onLine) break;
          await api("/api/unfurl", { body: { itemId: item.id } }).catch(() => {});
        }
        await flushUploadOutbox();
      } finally {
        running = false;
      }
    };
    const onOnline = () => setTimeout(() => void run(), 2000);
    window.addEventListener("online", onOnline);
    // Once after mount, as soon as the items cache has loaded (gives up after about 30 s).
    let tries = 0;
    const wait = setInterval(() => {
      if (stores.items.loaded || ++tries > 15) {
        clearInterval(wait);
        void run();
      }
    }, 2000);
    return () => {
      stopped = true;
      clearInterval(wait);
      window.removeEventListener("online", onOnline);
    };
  }, []);
  return null;
}
