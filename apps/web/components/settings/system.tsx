"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { signOut } from "firebase/auth";
import { CheckCircle2, Copy, Download, Plus, Smartphone, Trash2, XCircle } from "lucide-react";
import { EXTENSION_ID, FILE_LIMITS, type CaptureTokenInfo } from "@personalhub/shared";
import { formatBytes } from "@/lib/files/upload";
import { useHub, useSettings } from "@/components/providers/HubProvider";
import { purge, stores, updateSettings } from "@/lib/data/repos";
import { buildExportZip, downloadBytes } from "@/lib/data/backup";
import { firebaseAuth } from "@/lib/firebase/client";
import { api, ensureRecent2fa, errorMessage } from "@/lib/api/client";
import { relativeTime, shortDate, toastError } from "@/lib/ui";
import { Button, Checkbox, Field, Input, Select, Switch } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlay";
import { SectionTitle, SettingRow } from "./basic";
import { RestoreDialog } from "./RestoreDialog";

type BackupEntry = { key: string; at: number; bytes: number; counts: Record<string, number> };

/** §8.3: weekly automatic backups to R2 (Sunday cron run, newest 8 kept) with restore preview. */
function AutoBackups() {
  const [state, setState] = useState<{ enabled: boolean; backups: BackupEntry[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [restore, setRestore] = useState<{ data: Uint8Array; label: string } | null>(null);
  const load = useCallback(() => api<{ enabled: boolean; backups: BackupEntry[] }>("/api/backups").then(setState).catch(() => setState({ enabled: false, backups: [] })), []);
  useEffect(() => void load(), [load]);
  const run = async () => {
    setBusy("run");
    try {
      await api("/api/backups", { body: { action: "run" } });
      toast.success("Backup saved to R2");
      await load();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  };
  const preview = async (b: BackupEntry) => {
    setBusy(b.key);
    try {
      const { url } = await api<{ url: string }>("/api/backups", { body: { action: "url", key: b.key } });
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      setRestore({ data: new Uint8Array(await res.arrayBuffer()), label: `Backup from ${shortDate(b.at)}` });
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <SettingRow
        title="Automatic backups"
        description={!state ? "Loading…" : !state.enabled ? "Needs Cloudflare R2 (see Storage). Until then, export a ZIP regularly." : "Every Sunday the daily run saves a compressed backup to R2 and keeps the last 8."}
      >
        <Button size="sm" variant="outline" loading={busy === "run"} disabled={!state?.enabled} onClick={() => void run()}>Back up now</Button>
      </SettingRow>
      {state?.backups.length ? (
        <ul aria-label="Backups" className="mb-2 divide-y rounded-lg border text-[13px]">
          {state.backups.map((b) => (
            <li key={b.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="flex-1">{shortDate(b.at)} · {relativeTime(b.at)}</span>
              <span className="text-[12px] text-muted-foreground tabular-nums">{b.counts.items ?? 0} items · {formatBytes(b.bytes)}</span>
              <Button size="sm" variant="ghost" loading={busy === b.key} onClick={() => void preview(b)}>Preview restore</Button>
            </li>
          ))}
        </ul>
      ) : null}
      <RestoreDialog data={restore?.data ?? null} label={restore?.label ?? ""} onClose={() => setRestore(null)} />
    </>
  );
}

function Code({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted px-2.5 py-1.5 font-mono text-[12px]">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <button aria-label="Copy" onClick={() => void navigator.clipboard.writeText(children).then(() => toast.success("Copied"))}><Copy className="size-3.5 text-muted-foreground" /></button>
    </div>
  );
}

export function CaptureSection() {
  const settings = useSettings();
  const [tokens, setTokens] = useState<CaptureTokenInfo[] | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState("Chrome extension");
  const [scopes, setScopes] = useState({ capture: true, taxonomy: true });
  const [created, setCreated] = useState<string | null>(null);
  const [standalone, setStandalone] = useState<boolean | null>(null);
  const [swOk, setSwOk] = useState<boolean | null>(null);
  const [extVersion, setExtVersion] = useState<string | null>(null);
  useEffect(() => {
    fetch("/extension/version.json").then((r) => (r.ok ? r.json() : null)).then((v) => setExtVersion(v?.version ?? null), () => {});
  }, []);

  const load = useCallback(() => {
    api<CaptureTokenInfo[]>("/api/tokens").then(setTokens).catch((e) => { toast.error(errorMessage(e)); setTokens([]); });
  }, []);
  useEffect(load, [load]);

  const create = async () => {
    try {
      const r = await api<{ token: string }>("/api/tokens", { body: { name, scopes: [scopes.capture && "capture", scopes.taxonomy && "read:taxonomy", scopes.capture && "files:upload"].filter(Boolean) } });
      setCreated(r.token);
      setNewOpen(false);
      load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const revoke = async (id: string) => {
    try {
      await api(`/api/tokens/${id}`, { method: "DELETE" });
      toast.success("Token revoked");
      load();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const testShare = async () => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
    setSwOk(Boolean(await navigator.serviceWorker?.getRegistration?.()));
  };
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <>
      <SectionTitle title="Capture" description="Save from Chrome, Android and other tools." />
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold">Chrome / Edge extension{extVersion ? <span className="ml-1.5 font-normal text-muted-foreground">v{extVersion}</span> : null}</h3>
          <a href="/extension/personalhub-extension.zip" download><Button size="sm" variant="primary"><Download /> Download extension</Button></a>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
          <li>Unzip the download into a folder you&apos;ll keep (e.g. Documents\PersonalHub-extension).</li>
          <li>Open <code className="rounded bg-muted px-1">chrome://extensions</code> (or <code className="rounded bg-muted px-1">edge://extensions</code>), turn on <b>Developer mode</b>, click <b>Load unpacked</b> and pick that folder.</li>
          <li>Click the extension&apos;s icon → <b>Connect</b> → <b>Allow</b>. No token to copy. Repeat per browser profile.</li>
        </ol>
        <p className="text-[12px] text-muted-foreground">Same extension ID in every profile ({EXTENSION_ID}). Shortcuts: <b>Alt+Shift+S</b> quick save, <b>Alt+Shift+P</b> open popup. To update, download again, replace the folder and press reload on the extensions page.</p>
      </section>

      <div className="mt-6 mb-2 flex items-center justify-between">
        <h3 className="text-[13.5px] font-semibold">Capture tokens</h3>
        <Button size="sm" variant="outline" onClick={() => setNewOpen(true)}><Plus /> New token</Button>
      </div>
      {created ? (
        <div className="mb-3 space-y-2 rounded-lg border border-success/40 bg-success/10 p-3 text-[13px]">
          <p className="font-medium">Copy this token now — it won&apos;t be shown again.</p>
          <Code>{created}</Code>
          <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>Done</Button>
        </div>
      ) : null}
      {tokens === null ? <p className="text-[13px] text-muted-foreground">Loading…</p> : tokens.length ? (
        <ul className="divide-y rounded-lg border">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
              <div className="min-w-0 flex-1">
                <p className={t.revokedAt ? "text-muted-foreground line-through" : "font-medium"}>{t.name} <span className="font-mono text-xs text-muted-foreground">ph_…{t.last4}</span></p>
                <p className="text-[11.5px] text-muted-foreground">{t.scopes.join(", ")} · created {shortDate(t.createdAt)} · {t.lastUsedAt ? `used ${relativeTime(t.lastUsedAt)}` : "never used"}{t.revokedAt ? ` · revoked ${shortDate(t.revokedAt)}` : ""}</p>
              </div>
              {!t.revokedAt ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void revoke(t.id)}>Revoke</Button> : null}
            </li>
          ))}
        </ul>
      ) : <p className="rounded-lg border border-dashed px-3 py-4 text-[13px] text-muted-foreground">No tokens yet.</p>}

      <section className="mt-6 space-y-2">
        <h3 className="flex items-center gap-2 text-[13.5px] font-semibold"><Smartphone className="size-4" /> Android</h3>
        <ol className="list-decimal space-y-1 pl-5 text-[13px] text-muted-foreground">
          <li>Open this site in <b>Chrome for Android</b> → menu → <b>Install app</b>.</li>
          <li>In Instagram, LinkedIn, YouTube or Gallery tap Share → <b>Hub</b>. Pin it in the share sheet.</li>
          <li>No permissions are requested. Images are processed on the phone; originals stay in your gallery.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" onClick={() => void testShare()}>Test share target</Button>
          {standalone !== null ? (
            <span className="flex items-center gap-3 text-[12.5px]">
              <span className="flex items-center gap-1">{standalone ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-destructive" />} Installed app</span>
              <span className="flex items-center gap-1">{swOk ? <CheckCircle2 className="size-4 text-success" /> : <XCircle className="size-4 text-destructive" />} Service worker</span>
            </span>
          ) : null}
        </div>
        <SettingRow title="Instant save from share" description="Save immediately, then add details on the same screen.">
          <Switch checked={settings.instantShareSave} label="Instant save from share" onChange={(v) => void updateSettings({ instantShareSave: v }).catch(toastError)} />
        </SettingRow>
      </section>

      <section className="mt-6 space-y-2">
        <h3 className="text-[13.5px] font-semibold">Capture API</h3>
        <p className="text-[13px] text-muted-foreground">Any tool that sends HTTP (e.g. the Android “HTTP Shortcuts” app) can save with a token:</p>
        <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-[11.5px]">{`POST ${origin}/api/capture
Authorization: Bearer ph_…
Content-Type: application/json

{ "source": "api", "url": "https://…", "note": "optional" }`}</pre>
      </section>

      <Dialog open={newOpen} onOpenChange={setNewOpen} title="New capture token" footer={<Button variant="primary" disabled={!name.trim() || (!scopes.capture && !scopes.taxonomy)} onClick={() => void create()}>Create</Button>}>
        <div className="space-y-3">
          <Field label="Name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="space-y-1.5 text-[13px]">
            <label className="flex items-center gap-2"><Checkbox checked={scopes.capture} onChange={(v) => setScopes({ ...scopes, capture: v })} /> capture — save items</label>
            <label className="flex items-center gap-2"><Checkbox checked={scopes.taxonomy} onChange={(v) => setScopes({ ...scopes, taxonomy: v })} /> read:taxonomy — list areas, tags, projects</label>
          </div>
        </div>
      </Dialog>
    </>
  );
}

interface StorageUsage { driver: string; configured: boolean; files: number; bytes: number; savedBytes: number; limitBytes: number }

const R2_STEPS = [
  "Cloudflare dashboard → R2: the bucket personalhub-files exists (private, no public access).",
  "R2 → Manage API tokens → Create token: Object Read & Write, applied to personalhub-files only.",
  "CORS on the bucket allows PUT and GET from this site (and http://localhost:3000 for development).",
  "Vercel → Settings → Environment Variables: STORAGE_DRIVER=r2, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET=personalhub-files. Redeploy.",
  "Press Test connection below, then choose Cloudflare R2 as the mode.",
];

export function StorageSection() {
  const settings = useSettings();
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; steps: Record<string, string> } | null>(null);
  const [server, setServer] = useState<{ driver: string; configured: boolean } | null>(null);
  const load = useCallback(() => {
    // Driver status and usage are separate calls, so a usage failure never hides the R2 option.
    api<{ driver: string; configured: boolean }>("/api/storage/status").then(setServer, () => setServer({ driver: "none", configured: false }));
    api<StorageUsage>("/api/files/usage").then(setUsage, () => setUsage(null));
  }, []);
  useEffect(load, [load]);
  const thumbs = stores.items.all().filter((i) => !i.isDeleted && i.image?.blobId).length;
  const ready = server?.driver === "r2" && server.configured;
  const ratio = usage ? usage.bytes / usage.limitBytes : 0;

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      setTest(await api<{ ok: boolean; steps: Record<string, string> }>("/api/storage/test", { body: {} }));
    } catch (e) {
      setTest({ ok: false, steps: { error: errorMessage(e) } });
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <SectionTitle title="Storage" description="Files go to one private Cloudflare R2 bucket, compressed on your device first. Without R2, no files are stored." />
      <SettingRow
        title="Mode"
        description={server ? `Server: ${server.driver === "r2" ? (server.configured ? "Cloudflare R2 ready" : "R2 selected but credentials are missing") : "no file storage"}` : "Checking server…"}
      >
        <Select value={settings.storageMode} onChange={(e) => void updateSettings({ storageMode: e.target.value }).catch(toastError)} className="w-44" aria-label="Storage mode">
          <option value="none">No files</option>
          <option value="r2" disabled={!ready}>Cloudflare R2</option>
        </Select>
      </SettingRow>
      <SettingRow title="Test connection" description="Uploads, reads and deletes a 1 KB test file.">
        <div className="flex flex-col items-end gap-1">
          <Button size="sm" variant="outline" disabled={!ready} loading={testing} onClick={() => void runTest()}>Test connection</Button>
          {test ? (
            <span className={test.ok ? "text-[12px] text-success" : "text-[12px] text-destructive"}>
              {test.ok ? <CheckCircle2 className="mr-1 inline size-3" /> : <XCircle className="mr-1 inline size-3" />}
              {Object.entries(test.steps).map(([k, v]) => `${k}: ${v}`).join(" · ")}
            </span>
          ) : null}
        </div>
      </SettingRow>
      {usage && ready ? (
        <div className="border-b py-3.5">
          <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
            <span className="font-medium">Storage used</span>
            <span className="tabular-nums text-muted-foreground">{formatBytes(usage.bytes)} of {formatBytes(usage.limitBytes)} free tier · {usage.files} files</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Storage used" aria-valuenow={Math.round(ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
            <div className={ratio >= FILE_LIMITS.warnRatio ? "h-full bg-destructive" : "h-full bg-primary"} style={{ width: `${Math.min(100, Math.max(ratio * 100, usage.bytes ? 1 : 0))}%` }} />
          </div>
          <p className="mt-1.5 text-[12px] text-muted-foreground">
            {ratio >= FILE_LIMITS.warnRatio ? "Over 80% of the free tier: delete large files or empty the trash. " : ""}
            Compression saved {formatBytes(usage.savedBytes)}.
          </p>
        </div>
      ) : null}
      {!ready ? (
        <div className="mt-5 rounded-lg border p-3.5">
          <h3 className="mb-2 text-[13px] font-semibold">Set up R2 (one time)</h3>
          <ol className="list-decimal space-y-1.5 pl-5 text-[12.5px] text-muted-foreground">
            {R2_STEPS.map((t) => <li key={t}>{t}</li>)}
          </ol>
        </div>
      ) : null}
      <SettingRow title="Thumbnails without R2" description="In “No files” mode, keep a small (≤ 60 KB) WebP thumbnail of shared screenshots in Firestore.">
        <Switch checked={settings.thumbnails} label="Thumbnails" onChange={(v) => void updateSettings({ thumbnails: v }).catch(toastError)} />
      </SettingRow>
      {thumbs ? (
        <SettingRow title="Firestore thumbnails">
          <span className="text-[13px] tabular-nums text-muted-foreground">{thumbs} · ~{Math.round((thumbs * 45) / 1024)} MB</span>
        </SettingRow>
      ) : null}
    </>
  );
}

export function DataSection() {
  const settings = useSettings();
  const { user } = useHub();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const counts = {
    items: stores.items.all().filter((i) => !i.isDeleted).length,
    projects: stores.projects.all().filter((i) => !i.isDeleted).length,
    tasks: stores.tasks.all().filter((i) => !i.isDeleted).length,
    accounts: stores.accounts.all().filter((i) => !i.isDeleted).length,
    trash: (["items", "projects", "tasks", "accounts"] as const).reduce((n, s) => n + stores[s].all().filter((d) => d.isDeleted).length, 0),
  };

  const exportZip = async () => {
    try {
      await ensureRecent2fa("export");
    } catch (e) {
      return toast.error(errorMessage(e));
    }
    const bytes = buildExportZip(settings);
    downloadBytes(bytes, `personalhub-${new Date().toISOString().slice(0, 10)}.zip`);
    await updateSettings({ lastExportAt: Date.now() }).catch(() => {});
    toast.success("Export downloaded");
  };
  const purgeTrash = async () => {
    setBusy(true);
    try {
      let n = 0;
      for (const s of ["items", "projects", "tasks", "accounts"] as const) for (const d of stores[s].all().filter((x) => x.isDeleted)) { await purge(s, d.id); n++; }
      toast.success(`${n} entries deleted forever`);
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };
  const deleteAll = async () => {
    setBusy(true);
    try {
      // With 2FA on, api() prompts for a fresh code; without it the server wants a sign-in < 5 min old.
      await api("/api/data/delete-all", { body: { confirm: "DELETE" } });
      toast.success("All data deleted");
      await signOut(firebaseAuth());
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const signOutEverywhere = async () => {
    try {
      await api("/api/auth/revoke", { method: "POST", body: {} });
      toast.success("Signed out on all devices");
      await signOut(firebaseAuth());
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <>
      <SectionTitle title="Data" description="Your data, exportable at any time. Firestore on the free plan has no point-in-time recovery — exports are your backup." />
      <SettingRow title="Export everything" description={`JSON, Markdown (one file per item) and CSV in a ZIP. Never includes AI keys or tokens. Last export: ${settings.lastExportAt ? relativeTime(settings.lastExportAt) : "never"}.`}>
        <Button variant="primary" size="sm" onClick={() => void exportZip()}><Download /> Export ZIP</Button>
      </SettingRow>
      <SettingRow title="Restore from backup" description="Import a PersonalHub export ZIP. You see a dry-run preview before anything is written.">
        <Link href="/import"><Button size="sm" variant="outline">Open Import</Button></Link>
      </SettingRow>
      <AutoBackups />
      <SettingRow title="Document counts" description="Helps you stay within Firestore's free quota.">
        <span className="text-[13px] tabular-nums text-muted-foreground">{counts.items} items · {counts.projects} projects · {counts.tasks} tasks · {counts.accounts} accounts</span>
      </SettingRow>
      <SettingRow title="Trash" description={`${counts.trash} entries. Purged automatically after 30 days.`}>
        <div className="flex gap-2">
          <Link href="/trash"><Button size="sm" variant="outline">Open Trash</Button></Link>
          <Button size="sm" variant="outline" className="text-destructive" loading={busy} disabled={!counts.trash} onClick={() => void purgeTrash()}>Purge now</Button>
        </div>
      </SettingRow>
      <SettingRow title="Sign out everywhere" description="Revokes sessions on all devices.">
        <Button size="sm" variant="outline" onClick={() => void signOutEverywhere()}>Sign out everywhere</Button>
      </SettingRow>
      <SettingRow title="Delete all my data" description="Permanently deletes everything in your hub. Requires re-authentication.">
        <Button size="sm" variant="danger" onClick={() => setConfirmOpen(true)}><Trash2 /> Delete all data</Button>
      </SettingRow>
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen} title="Delete all data?" description={`Everything for ${user?.email} will be permanently deleted. This cannot be undone. Export a backup first.`} footer={<Button variant="danger" disabled={typed !== "DELETE"} loading={busy} onClick={() => void deleteAll()}>Delete everything</Button>}>
        <Field label='Type "DELETE" to confirm'><Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" /></Field>
      </Dialog>
    </>
  );
}
