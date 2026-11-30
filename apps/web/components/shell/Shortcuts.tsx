"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isTypingTarget } from "@/lib/ui";
import { Kbd } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlay";

/** `G` then a letter (§8.4). Exported for the shortcuts sheet and the Help center. */
export const GO_KEYS: Array<{ key: string; href: string; label: string }> = [
  { key: "h", href: "/", label: "Home" },
  { key: "i", href: "/inbox", label: "Inbox" },
  { key: "l", href: "/library", label: "Library" },
  { key: "p", href: "/projects", label: "Projects" },
  { key: "t", href: "/tasks", label: "Tasks" },
  { key: "o", href: "/opportunities", label: "Opportunities" },
  { key: "a", href: "/assistant", label: "Assistant" },
  { key: "r", href: "/review", label: "Weekly review" },
  { key: "s", href: "/settings/general", label: "Settings" },
];

export const SHORTCUT_GROUPS: Array<{ title: string; rows: Array<{ keys: string[]; label: string }> }> = [
  {
    title: "Anywhere",
    rows: [
      { keys: ["Ctrl", "K"], label: "Search and commands" },
      { keys: ["N"], label: "Quick capture" },
      { keys: ["?"], label: "This list of shortcuts" },
      ...GO_KEYS.map((g) => ({ keys: ["G", g.key.toUpperCase()], label: `Go to ${g.label}` })),
    ],
  },
  {
    title: "Inbox",
    rows: [
      { keys: ["J"], label: "Next item" },
      { keys: ["E"], label: "Open the item" },
      { keys: ["X"], label: "Select the item" },
      { keys: ["K"], label: "Keep" },
      { keys: ["A"], label: "Accept all suggestions" },
      { keys: ["R"], label: "Archive" },
      { keys: ["D"], label: "Delete" },
      { keys: ["S"], label: "Ask AI" },
    ],
  },
  {
    title: "Library",
    rows: [
      { keys: ["Shift", "Click"], label: "Select a range" },
      { keys: ["tag:", "kind:", "area:", "has:files"], label: "Search operators" },
    ],
  },
];

/** Global `?` sheet and `G` + letter navigation. Ignored while typing or when a dialog is open. */
export function Shortcuts() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const pendingG = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (document.querySelector("[role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (pendingG.current && Date.now() - pendingG.current < 1200) {
        pendingG.current = 0;
        // Whatever follows G is consumed, so "G then D" never deletes on the Inbox.
        e.preventDefault();
        e.stopImmediatePropagation();
        const go = GO_KEYS.find((g) => g.key === k);
        if (go) router.push(go.href);
        return;
      }
      if (k === "g" && !e.shiftKey) pendingG.current = Date.now();
    };
    // Capture phase so "G then I" isn't also read by page shortcuts (e.g. Inbox keys).
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [router]);

  return (
    <Dialog open={open} onOpenChange={setOpen} title="Keyboard shortcuts" description="Press ? anywhere to open this list.">
      <div className="space-y-4">
        {SHORTCUT_GROUPS.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3 className="mb-1 text-xs font-medium text-muted-foreground uppercase">{g.title}</h3>
            <ul className="divide-y text-[13px]">
              {g.rows.map((r) => (
                <li key={r.label} className="flex items-center justify-between gap-3 py-1.5">
                  <span>{r.label}</span>
                  <span className="flex shrink-0 gap-1">{r.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="text-[12px] text-muted-foreground">More in <Link href="/help" className="underline underline-offset-2" onClick={() => setOpen(false)}>Help</Link>.</p>
      </div>
    </Dialog>
  );
}
