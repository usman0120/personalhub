"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useHub } from "@/components/providers/HubProvider";
import { UiProvider } from "@/components/shell/UiProvider";
import { BottomNav, Sidebar, TopBar } from "@/components/shell/Nav";
import { OfflineBanner } from "@/components/shell/Overlays";
import { SearchProvider } from "@/lib/search";
import { SecurityBanner } from "@/components/security/StepUp";
import { ListSkeleton } from "@/components/ui/states";

// Loaded after the first paint (v1.1.1 performance): dialogs open on demand, and the background
// workers only run once the session is confirmed.
const Shortcuts = dynamic(() => import("@/components/shell/Shortcuts").then((m) => m.Shortcuts), { ssr: false });
const CommandPalette = dynamic(() => import("@/components/shell/CommandPalette").then((m) => m.CommandPalette), { ssr: false });
const QuickCaptureDialog = dynamic(() => import("@/components/capture/QuickCapture").then((m) => m.QuickCaptureDialog), { ssr: false });
const ItemDrawer = dynamic(() => import("@/components/shell/Overlays").then((m) => m.ItemDrawer), { ssr: false });
const StepUpHost = dynamic(() => import("@/components/security/StepUp").then((m) => m.StepUpHost), { ssr: false });
const ReminderTicker = dynamic(() => import("@/components/shell/ReminderTicker").then((m) => m.ReminderTicker), { ssr: false });
const AiQueue = dynamic(() => import("@/components/shell/AiQueue").then((m) => m.AiQueue), { ssr: false });
const EmbedQueue = dynamic(() => import("@/components/shell/EmbedQueue").then((m) => m.EmbedQueue), { ssr: false });
const OfflineSync = dynamic(() => import("@/components/shell/OfflineSync").then((m) => m.OfflineSync), { ssr: false });

/**
 * Pages that only read the local store on mount, so the server can render them (and the shell) before
 * sign-in is known. The first paint then already shows the real page (e.g. Quick capture on Home);
 * data fills in from the device cache. Other pages wait for the session.
 */
const LOCAL_ONLY = /^\/(inbox|library|tasks|projects|opportunities|review)?$/;

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status } = useHub();
  const router = useRouter();
  const pathname = usePathname();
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

  // "cached": a verified device renders from its cache while Firebase loads (v1.1.1).
  const renderable = status === "ready" || status === "cached" || (status === "loading" && LOCAL_ONLY.test(pathname));
  if (!renderable) {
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
        {status === "ready" ? (
          <>
            <ReminderTicker />
            <AiQueue />
            <EmbedQueue />
            <OfflineSync />
          </>
        ) : null}
      </SearchProvider>
    </UiProvider>
  );
}
