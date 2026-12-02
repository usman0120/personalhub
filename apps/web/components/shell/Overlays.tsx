"use client";

import { useEffect, useState } from "react";
import { Check, CloudOff, RefreshCw } from "lucide-react";
import { Sheet } from "@/components/ui/overlay";
import { ItemDetail } from "@/components/item/ItemDetail";
import { useUi } from "./UiProvider";

export function ItemDrawer() {
  const { itemId, openItem } = useUi();
  return (
    <Sheet open={Boolean(itemId)} onOpenChange={(v) => !v && openItem(null)} title="Item">
      {itemId ? <ItemDetail id={itemId} onClose={() => openItem(null)} /> : null}
    </Sheet>
  );
}

type SyncState = "online" | "offline" | "syncing" | "synced";

export function OfflineBanner() {
  const [state, setState] = useState<SyncState>("online");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasOffline = false;
    let gen = 0;
    const onOffline = () => {
      gen++;
      wasOffline = true;
      clearTimeout(timer);
      setState("offline");
    };
    const onOnline = async () => {
      if (!wasOffline) return setState("online");
      const my = ++gen;
      clearTimeout(timer);
      setState("syncing");
      // Firebase is loaded only now (never in the startup bundle): wait for queued writes to reach the server.
      try {
        const [{ waitForPendingWrites }, { firestore }] = await Promise.all([import("firebase/firestore"), import("@/lib/firebase/client")]);
        await Promise.race([waitForPendingWrites(firestore()), new Promise((r) => setTimeout(r, 20_000))]);
      } catch {
        /* sync status is informational only */
      }
      if (my !== gen) return;
      wasOffline = false;
      setState("synced");
      timer = setTimeout(() => setState("online"), 3000);
    };
    if (!navigator.onLine) onOffline();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      gen++;
      clearTimeout(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);
  if (state === "online") return null;
  const synced = state === "synced";
  return (
    <div role="status" aria-live="polite" className={`flex items-center justify-center gap-2 border-b px-4 py-1.5 text-xs text-foreground ${synced ? "bg-success/15" : "bg-warning/15"}`}>
      {synced ? <Check className="size-3.5" /> : state === "syncing" ? <RefreshCw className="size-3.5 animate-spin" /> : <CloudOff className="size-3.5" />}
      {state === "offline" ? "Offline — your changes are saved on this device and will sync" : state === "syncing" ? "Syncing…" : "All changes synced"}
    </div>
  );
}
