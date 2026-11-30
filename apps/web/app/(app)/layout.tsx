"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useHub } from "@/components/providers/HubProvider";
import { UiProvider } from "@/components/shell/UiProvider";
import { BottomNav, Sidebar, TopBar } from "@/components/shell/Nav";
import dynamic from "next/dynamic";
import { ItemDrawer, OfflineBanner } from "@/components/shell/Overlays";
import { QuickCaptureDialog } from "@/components/capture/QuickCapture";
import { SearchProvider } from "@/lib/search";
import { SecurityBanner, StepUpHost } from "@/components/security/StepUp";
import { ReminderTicker } from "@/components/shell/ReminderTicker";
import { AiQueue } from "@/components/shell/AiQueue";
import { EmbedQueue } from "@/components/shell/EmbedQueue";
import { ListSkeleton } from "@/components/ui/states";

// Opened on demand (Ctrl+K): keep cmdk + palette out of the first-load bundle.
const Shortcuts = dynamic(() => import("@/components/shell/Shortcuts").then((m) => m.Shortcuts), { ssr: false });
const CommandPalette = dynamic(() => import("@/components/shell/CommandPalette").then((m) => m.CommandPalette), { ssr: false });

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status } = useHub();
  const router = useRouter();
  useEffect(() => {
    if (status === "signedOut" || status === "rejected" || status === "mfa") {
      // Come back here after signing in (e.g. /connect/extension opened by the extension).
      const here = window.location.pathname + window.location.search;
      try {
        if (here !== "/") sessionStorage.setItem("ph-next", here);
      } catch {
        /* storage blocked */
      }
      router.replace("/signin");
    }
  }, [status, router]);

  if (status !== "ready") {
    return (
      // Static shell skeleton (no data hooks) so the frame paints before auth and the cache resolve.
      <div className="flex min-h-dvh" aria-busy="true">
        <div className="hidden h-dvh w-56 shrink-0 border-r bg-sidebar lg:block" />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="h-12 border-b" />
          <ListSkeleton rows={8} />
        </div>
      </div>
    );
  }
  return (
    <UiProvider>
      <SearchProvider>
        <div className="flex min-h-dvh">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <OfflineBanner />
            <SecurityBanner />
            <main id="main" className="flex min-h-0 flex-1 flex-col pb-16 md:pb-0">{children}</main>
          </div>
        </div>
        <BottomNav />
        <QuickCaptureDialog />
        <CommandPalette />
        <Shortcuts />
        <ItemDrawer />
        <StepUpHost />
        <ReminderTicker />
        <AiQueue />
        <EmbedQueue />
      </SearchProvider>
    </UiProvider>
  );
}
