"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ShieldAlert, ShieldCheck, X } from "lucide-react";
import { setStepUpHandler } from "@/lib/api/client";
import { useHub } from "@/components/providers/HubProvider";
import { Button, Input } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlay";

/**
 * Hosts the "enter a 2FA code" prompt used by sensitive actions (§2.1). `api()` calls the registered
 * handler when a route answers MFA_REQUIRED (stepUp), then retries the request once.
 */
export function StepUpHost() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const resolver = useRef<((v: string | null) => void) | null>(null);

  useEffect(() => {
    setStepUpHandler(
      () =>
        new Promise<string | null>((resolve) => {
          resolver.current?.(null);
          resolver.current = resolve;
          setCode("");
          setOpen(true);
        }),
    );
    return () => setStepUpHandler(null);
  }, []);

  const finish = (v: string | null) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && finish(null)}
      title="Confirm it's you"
      description="This action needs a fresh code from your authenticator app."
      className="max-w-sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => finish(null)}>Cancel</Button>
          <Button variant="primary" disabled={code.replace(/\s/g, "").length !== 6} onClick={() => finish(code.replace(/\s/g, ""))}>Confirm</Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.replace(/\s/g, "").length === 6) finish(code.replace(/\s/g, ""));
        }}
      >
        <Input
          autoFocus
          aria-label="Authenticator code"
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono tracking-widest"
          placeholder="123 456"
        />
      </form>
    </Dialog>
  );
}

const DISMISS_KEY = "ph-2fa-nudge-dismissed";

/** Nudges the owner to turn on 2FA, and insists after a recovery code was used. */
export function SecurityBanner() {
  const { security } = useHub();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);
  if (!security || security.enabled) return null;
  if (security.reenrolRequired) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-b bg-destructive/10 px-4 py-1.5 text-center text-xs">
        <ShieldAlert className="size-3.5 text-destructive" /> A recovery code was used, so 2FA is off.
        <Link href="/settings/security" className="font-medium underline underline-offset-2">Set it up again</Link>
      </div>
    );
  }
  if (dismissed) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-b px-4 py-1.5 text-center text-xs text-muted-foreground">
      <ShieldCheck className="size-3.5" /> Protect your hub with an authenticator app.
      <Link href="/settings/security" className="font-medium text-foreground underline underline-offset-2">Turn on 2FA</Link>
      <button
        aria-label="Dismiss"
        className="rounded p-0.5 hover:bg-accent"
        onClick={() => {
          setDismissed(true);
          try {
            localStorage.setItem(DISMISS_KEY, "1");
          } catch {
            /* private mode */
          }
        }}
      >
        <X className="size-3" />
      </button>
    </div>
  );
}
