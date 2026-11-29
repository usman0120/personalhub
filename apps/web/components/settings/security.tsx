"use client";

import { useCallback, useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { toast } from "sonner";
import { Copy, Download, LogOut, Monitor, Puzzle, ShieldCheck, ShieldOff } from "lucide-react";
import type { CaptureTokenInfo, SessionInfo } from "@personalhub/shared";
import { useHub } from "@/components/providers/HubProvider";
import { api, errorMessage } from "@/lib/api/client";
import { downloadBytes } from "@/lib/data/backup";
import { firestore } from "@/lib/firebase/client";
import { uid } from "@/lib/data/repos";
import { relativeTime, shortDate } from "@/lib/ui";
import { Button, Input } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlay";
import { ErrorState, ListSkeleton } from "@/components/ui/states";
import { SectionTitle, SettingRow } from "./basic";

const clean = (v: string) => v.replace(/\s/g, "");

function EnableDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSetup(null);
    setCodes(null);
    setCode("");
    setError(null);
    api<{ secret: string; qr: string }>("/api/auth/mfa/setup", { body: {} }).then(setSetup, (e) => setError(errorMessage(e)));
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ recoveryCodes: string[] }>("/api/auth/mfa/enable", { body: { code: clean(code) } });
      setCodes(r.recoveryCodes);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const text = codes ? `PersonalHub recovery codes (each works once)\n\n${codes.join("\n")}\n` : "";
  const close = () => {
    if (codes) onDone();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => (o ? onOpenChange(true) : close())}
      title={codes ? "Save your recovery codes" : "Turn on two-factor authentication"}
      description={codes ? "If you lose your phone, one of these codes gets you in once. They are shown only now." : "Scan the QR code with Google Authenticator, Microsoft Authenticator, Aegis or 2FAS."}
      footer={
        codes ? (
          <Button variant="primary" onClick={close}>I saved them</Button>
        ) : (
          <Button variant="primary" loading={busy} disabled={clean(code).length !== 6 || !setup} onClick={() => void confirm()}>Turn on</Button>
        )
      }
    >
      {codes ? (
        <div className="space-y-3">
          <ul className="grid grid-cols-2 gap-1.5 rounded-lg border bg-muted/40 p-3 font-mono text-[13px]">
            {codes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(text).then(() => toast.success("Copied"))}><Copy /> Copy</Button>
            <Button size="sm" variant="outline" onClick={() => downloadBytes(new TextEncoder().encode(text), "personalhub-recovery-codes.txt", "text/plain")}><Download /> Download .txt</Button>
          </div>
          <p className="text-[12px] text-muted-foreground">Keep them in your password manager, not in PersonalHub. Every other device was signed out.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {setup ? (
            <div className="flex flex-col items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- data: URL generated server-side */}
              <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded-md border bg-white p-1" />
              <p className="text-[12px] text-muted-foreground">Can&apos;t scan? Enter this setup key:</p>
              <code className="rounded bg-muted px-2 py-1 text-[12.5px] tracking-wider break-all">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code>
            </div>
          ) : !error ? <ListSkeleton rows={2} /> : null}
          <form onSubmit={(e) => { e.preventDefault(); if (clean(code).length === 6) void confirm(); }}>
            <label className="block text-[13px] font-medium">
              6-digit code from the app
              <Input autoComplete="one-time-code" inputMode="numeric" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 font-mono tracking-widest" />
            </label>
          </form>
          {error ? <p role="alert" className="text-[13px] text-destructive">{error}</p> : null}
        </div>
      )}
    </Dialog>
  );
}

function DisableDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/auth/mfa/disable", { body: { code: clean(code) } });
      toast.success("Two-factor authentication is off");
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      setCode("");
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Turn off 2FA?" description="Your password or Google sign-in alone will open the hub again." className="max-w-sm" footer={<Button variant="danger" loading={busy} disabled={clean(code).length !== 6} onClick={() => void submit()}>Turn off</Button>}>
      <Input aria-label="Authenticator code" autoComplete="one-time-code" inputMode="numeric" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} className="font-mono tracking-widest" placeholder="123 456" />
    </Dialog>
  );
}

const METHOD: Record<SessionInfo["method"], string> = { google: "Google", password: "Password", recovery: "Recovery code", custom: "Token" };

function Sessions() {
  const [list, setList] = useState<SessionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<SessionInfo[]>("/api/auth/sessions").then(setList, (e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);
  const revoke = async (body: { sid: string } | { scope: "others" | "all" }) => {
    try {
      const r = await api<{ revoked: number }>("/api/auth/sessions", { body });
      toast.success("scope" in body && body.scope === "others" ? `Signed out ${r.revoked} other device${r.revoked === 1 ? "" : "s"}` : "Signed out");
      load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <>
      <div className="mt-8 mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-semibold">Devices and sessions</h3>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!list || list.length < 2} onClick={() => void revoke({ scope: "others" })}>Sign out other devices</Button>
          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void revoke({ scope: "all" })}>Sign out everywhere</Button>
        </div>
      </div>
      {error ? <ErrorState message={error} onRetry={load} /> : !list ? <ListSkeleton rows={2} /> : (
        <ul className="divide-y rounded-lg border" aria-label="Signed-in devices">
          {list.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-3 py-2.5">
              <Monitor className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">
                  {s.deviceName}
                  {s.current ? <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">This device</span> : null}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  {[s.city, s.country].filter(Boolean).join(", ") || "Unknown location"} · {METHOD[s.method]}{s.mfa ? " + 2FA" : ""} · active {relativeTime(s.lastSeenAt)} · since {shortDate(s.createdAt)}
                </p>
              </div>
              {!s.current ? <Button size="sm" variant="ghost" onClick={() => void revoke({ sid: s.id })}><LogOut /> Sign out</Button> : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Capture tokens per browser/profile (§5.2): last use and revoke. Revoking stops only that browser. */
function ConnectedApps() {
  const [tokens, setTokens] = useState<CaptureTokenInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    api<CaptureTokenInfo[]>("/api/tokens").then((t) => setTokens(t.filter((x) => !x.revokedAt)), (e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);
  const revoke = async (t: CaptureTokenInfo) => {
    try {
      await api(`/api/tokens/${t.id}`, { method: "DELETE" });
      toast.success(`${t.name} disconnected`);
      load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <>
      <h3 className="mt-8 mb-2 text-[13.5px] font-semibold">Connected apps</h3>
      {error ? <ErrorState message={error} onRetry={load} /> : !tokens ? <ListSkeleton rows={2} /> : tokens.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-[13px] text-muted-foreground">No extensions or tools connected.</p>
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Connected apps">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <Puzzle className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">{t.name}</p>
                <p className="text-[12px] text-muted-foreground">{t.scopes.join(", ")} · {t.lastUsedAt ? `used ${relativeTime(t.lastUsedAt)}` : "never used"} · since {shortDate(t.createdAt)}</p>
              </div>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void revoke(t)}>Revoke</Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface AuditEntry { id: string; type: string; meta: Record<string, unknown>; createdAt: number }
const AUDIT_LABEL: Record<string, string> = {
  "session.created": "Signed in",
  "session.revoked": "Signed out",
  "mfa.enabled": "2FA turned on",
  "mfa.disabled": "2FA turned off",
  "mfa.verified": "2FA code accepted",
  "mfa.failed": "Wrong 2FA code",
  "mfa.locked": "2FA locked after wrong codes",
  "mfa.stepup": "Confirmed with 2FA",
  "mfa.recovery_used": "Recovery code used",
  "token.created": "Capture token created",
  "token.revoked": "Capture token revoked",
  "device.added": "Notification device added",
  "device.removed": "Notification device removed",
  "file.deleted": "File deleted",
  "data.exported": "Data exported",
  alert: "Security alert",
};
const describe = (e: AuditEntry) => {
  const m = e.meta ?? {};
  const parts = [m.device, [m.city, m.country].filter(Boolean).join(", "), m.name, m.title, m.scope ? `scope: ${m.scope}` : null].filter(Boolean);
  return parts.join(" · ");
};

function AuditLog() {
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    getDocs(query(collection(firestore(), "users", uid(), "audit"), orderBy("createdAt", "desc"), limit(100)))
      .then((s) => setRows(s.docs.map((d) => ({ id: d.id, type: d.data().type, meta: d.data().meta ?? {}, createdAt: d.data().createdAt?.toMillis?.() ?? 0 }))))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(load, [load]);
  return (
    <>
      <h3 className="mt-8 mb-2 text-[13.5px] font-semibold">Security log</h3>
      {error ? <ErrorState message={error} onRetry={load} /> : !rows ? <ListSkeleton rows={3} /> : rows.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-[13px] text-muted-foreground">No security events yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border text-[13px]" aria-label="Security log">
          {rows.map((r) => (
            <li key={r.id} className="flex gap-3 px-3 py-2">
              <span className="w-28 shrink-0 text-muted-foreground tabular-nums">{shortDate(r.createdAt, true)}</span>
              <span className={r.type === "mfa.failed" || r.type === "mfa.locked" || r.type === "alert" ? "font-medium" : ""}>{AUDIT_LABEL[r.type] ?? r.type}</span>
              <span className="min-w-0 truncate text-muted-foreground">{describe(r)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function SecuritySection() {
  const { security, refreshSecurity } = useHub();
  const [enableOpen, setEnableOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const refresh = () => void refreshSecurity().catch(() => {});
  return (
    <>
      <SectionTitle title="Security" description="Owner-only access: a password or Google sign-in plus a code from your authenticator app." />
      <SettingRow
        title="Two-factor authentication"
        description={
          security?.enabled
            ? `On. Every new device needs a code. ${security.recoveryRemaining} recovery code${security.recoveryRemaining === 1 ? "" : "s"} left.`
            : "Off. Anyone with your password or Google session can open the hub."
        }
      >
        {!security ? null : security.enabled ? (
          <Button size="sm" variant="outline" onClick={() => setDisableOpen(true)}><ShieldOff /> Turn off</Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setEnableOpen(true)}><ShieldCheck /> Turn on</Button>
        )}
      </SettingRow>
      <Sessions />
      <ConnectedApps />
      <AuditLog />
      <p className="mt-6 text-[12px] text-muted-foreground">
        Also in the Firebase console: Authentication › Settings › User actions → turn off <em>Enable create (sign-up)</em>, and keep only the providers you use.
      </p>
      <EnableDialog open={enableOpen} onOpenChange={setEnableOpen} onDone={refresh} />
      <DisableDialog open={disableOpen} onOpenChange={setDisableOpen} onDone={refresh} />
    </>
  );
}
