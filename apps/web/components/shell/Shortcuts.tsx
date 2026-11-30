"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SHORTCUT_SCOPES, SHORTCUTS, shortcutsIn, type Shortcut } from "@personalhub/shared";
import { isTypingTarget } from "@/lib/ui";
import { Kbd } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlay";

/** The registry rendered as grouped lists (used by the `?` sheet and Help › Keyboard shortcuts). */
export function ShortcutList({ scopes = Object.keys(SHORTCUT_SCOPES) as Shortcut["scope"][] }: { scopes?: Shortcut["scope"][] }) {
  return (
    <div className="space-y-4">
      {scopes.map((scope) => (
        <section key={scope} aria-label={SHORTCUT_SCOPES[scope]}>
          <h3 className="mb-1 text-xs font-medium text-muted-foreground uppercase">{SHORTCUT_SCOPES[scope]}</h3>
          <ul className="divide-y text-[13px]">
            {shortcutsIn(scope).map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                <span>{s.help}</span>
                <span className="flex shrink-0 gap-1">{s.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const GO = SHORTCUTS.filter((s) => s.scope === "go");

/** Global `?` sheet and `G` + letter navigation. Ignored while typing or when a dialog is open. */
export function Shortcuts() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const pendingG = useRef(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey || e.key === "Shift") return;
      const k = e.key.toLowerCase();
      if (pendingG.current && Date.now() - pendingG.current < 1200) {
        pendingG.current = 0;
        // Whatever follows G is consumed, so "G then D" never deletes on the Inbox.
        e.preventDefault();
        e.stopImmediatePropagation();
        const go = GO.find((g) => g.key === k);
        if (go?.href) router.push(go.href);
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (document.querySelector("[role=dialog]")) return;
      if (k === "g" && !e.shiftKey) pendingG.current = Date.now();
    };
    // Capture phase so "G then I" isn't also read by page shortcuts (e.g. Inbox keys).
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [router]);

  return (
    <Dialog open={open} onOpenChange={setOpen} title="Keyboard shortcuts" description="Press ? anywhere to open this list.">
      <ShortcutList scopes={["global", "go", "inbox", "library"]} />
      <p className="mt-4 text-[12px] text-muted-foreground">
        More in <Link href="/help/shortcuts" className="underline underline-offset-2" onClick={() => setOpen(false)}>Help › Keyboard shortcuts</Link>.
      </p>
    </Dialog>
  );
}
