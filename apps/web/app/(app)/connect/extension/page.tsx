"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Puzzle, ShieldCheck } from "lucide-react";
import { EXTENSION_ID } from "@personalhub/shared";
import { api, errorMessage } from "@/lib/api/client";
import { deviceLabel } from "@/lib/notifications";
import { Button, Input } from "@/components/ui/primitives";

type ChromeRuntime = { runtime?: { sendMessage?: (id: string, msg: unknown, cb: (r: unknown) => void) => void; lastError?: unknown } };

/** Talks to the extension (externally_connectable). Resolves null when it isn't installed. */
function message<T>(msg: unknown): Promise<T | null> {
  const chrome = (globalThis as { chrome?: ChromeRuntime }).chrome;
  if (!chrome?.runtime?.sendMessage) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      chrome.runtime!.sendMessage!(EXTENSION_ID, msg, (r) => resolve(chrome.runtime!.lastError ? null : (r as T)));
    } catch {
      resolve(null);
    }
  });
}

/**
 * One-click extension connect (§5.2): opened by the extension. Allow creates a capture token
 * (capture, read:taxonomy, files:upload) named after this browser and hands it to the extension.
 */
export default function ConnectExtensionPage() {
  const [state, setState] = useState<"checking" | "missing" | "ready" | "connecting" | "done">("checking");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(deviceLabel().name.replace(" (app)", ""));
    void message<{ ok: boolean }>({ type: "ping" }).then((r) => setState(r?.ok ? "ready" : "missing"));
  }, []);

  const allow = async () => {
    setState("connecting");
    setError(null);
    try {
      const { token } = await api<{ token: string }>("/api/tokens", {
        body: { name: `Extension · ${name.trim() || "Browser"}`.slice(0, 60), scopes: ["capture", "read:taxonomy", "files:upload"] },
      });
      const r = await message<{ ok: boolean; error?: string }>({ type: "connect", token, name: name.trim() });
      if (!r?.ok) throw new Error(r?.error ?? "The extension didn't answer. Is it installed in this browser profile?");
      setState("done");
    } catch (e) {
      setError(errorMessage(e));
      setState("ready");
    }
  };

  return (
    <div className="flex flex-1 items-start justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm">
        <Puzzle className="mb-3 size-6 text-primary" />
        {state === "done" ? (
          <>
            <h1 className="text-base font-semibold"><CheckCircle2 className="mr-1.5 inline size-4 text-success" />Extension connected</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">This tab closes by itself. Revoke it any time in Settings › Security › Connected apps.</p>
          </>
        ) : state === "missing" ? (
          <>
            <h1 className="text-base font-semibold">Install the extension first</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">It isn&apos;t installed in this browser profile (or is disabled). Download it, load it, then press Connect in the extension.</p>
            <Link href="/settings/capture" className="mt-4 inline-block"><Button variant="primary" size="sm">Download extension</Button></Link>
          </>
        ) : (
          <>
            <h1 className="text-base font-semibold">Allow this browser to save to your hub?</h1>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Creates a token that can only <b>capture</b>, read your areas and tags, and <b>upload files</b>. It can&apos;t read or delete anything else.
            </p>
            <label className="mt-4 block text-[13px] font-medium">
              Name for this browser
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="mt-1" placeholder="Chrome · Windows · Work" />
            </label>
            {error ? <p role="alert" className="mt-3 text-[13px] text-destructive">{error}</p> : null}
            <div className="mt-5 flex items-center gap-2">
              <Button variant="primary" loading={state === "connecting" || state === "checking"} onClick={() => void allow()}><ShieldCheck /> Allow</Button>
              <Link href="/"><Button variant="ghost">Cancel</Button></Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
