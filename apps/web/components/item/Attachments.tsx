"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FileText, ImageIcon, Paperclip, Trash2, Upload } from "lucide-react";
import type { FileDoc, Item } from "@personalhub/shared";
import { useSettings } from "@/components/providers/HubProvider";
import { api, errorMessage } from "@/lib/api/client";
import { uid } from "@/lib/data/repos";
import { fsReady } from "@/lib/firebase/lazy";
import { fileUrl, formatBytes, savedLabel, uploadFile, UploadQueuedError } from "@/lib/files/upload";
import { Button, Checkbox, cn, Skeleton } from "@/components/ui/primitives";

export function useItemFiles(itemId: string) {
  const [files, setFiles] = useState<FileDoc[] | null>(null);
  useEffect(() => {
    // Firestore is loaded lazily (lib/firebase/lazy.ts) so the item drawer doesn't pull it into startup.
    let unsub: (() => void) | undefined;
    let cancelled = false;
    void fsReady().then(({ sdk, db }) => {
      if (cancelled) return;
      const q = sdk.query(sdk.collection(db, "users", uid(), "files"), sdk.where("itemId", "==", itemId));
      unsub = sdk.onSnapshot(
        q,
        (s) => setFiles(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FileDoc, "id">) })).filter((f) => f.status === "ready").sort((a, b) => a.createdAt - b.createdAt)),
        () => setFiles([]),
      );
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [itemId]);
  return files;
}

/** Image from R2 via a short-lived presigned URL (thumbnail or full). */
export function FileImage({ fileId, variant, alt = "", className }: { fileId: string; variant: "thumb" | "full"; alt?: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fileUrl(fileId, variant).then((u) => live && setSrc(u), () => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [fileId, variant]);
  if (failed) return <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}><ImageIcon className="size-4" /></div>;
  if (!src) return <Skeleton className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- presigned R2 URL
  return <img src={src} alt={alt} loading="lazy" className={className} onError={() => variant === "thumb" && setFailed(true)} />;
}

async function openFile(f: FileDoc) {
  try {
    window.open(await fileUrl(f.id, "full"), "_blank", "noopener,noreferrer");
  } catch (e) {
    toast.error(errorMessage(e));
  }
}

/** Upload with progress toast + "Saved 1.2 MB (64%)" (§3.3). Returns the file ids that were added. */
export async function uploadWithToast(files: File[], itemId: string, original = false): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    const t = toast.loading(`Uploading ${file.name}…`);
    try {
      const r = await uploadFile(file, itemId, { original });
      ids.push(r.fileId);
      const saved = savedLabel(r);
      toast.success(r.duplicate ? `${file.name} is already attached` : `${file.name} uploaded${saved ? ` · ${saved}` : ""}`, {
        id: t,
        description: r.elsewhere ? "An identical file is attached to another item." : undefined,
      });
    } catch (e) {
      // Offline: the file is kept on this device and uploads on reconnect (lib/offline/outbox.ts).
      if (e instanceof UploadQueuedError) toast.info(e.message, { id: t });
      else toast.error(errorMessage(e), { id: t });
    }
  }
  return ids;
}

export function filesFromEvent(e: { clipboardData?: DataTransfer | null; dataTransfer?: DataTransfer | null }): File[] {
  const dt = e.clipboardData ?? e.dataTransfer;
  return dt ? Array.from(dt.files) : [];
}

/** Attachments section of the item detail: grid of files, drop/paste/pick to upload. */
export function Attachments({ item }: { item: Item }) {
  const settings = useSettings();
  const files = useItemFiles(item.id);
  const [original, setOriginal] = useState(false);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const enabled = settings.storageMode === "r2";
  const visible = files?.filter((f) => f.id !== item.image?.fileId) ?? null;

  const upload = async (list: File[]) => {
    if (!list.length) return;
    setBusy(true);
    await uploadWithToast(list, item.id, original);
    setBusy(false);
  };
  const remove = async (f: FileDoc) => {
    try {
      await api(`/api/files/${f.id}`, { method: "DELETE" });
      toast.success(`${f.name} deleted`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (!enabled && !visible?.length) {
    return (
      <p className="text-[12px] text-muted-foreground">
        <Paperclip className="mr-1 inline size-3" />Attach files by turning on Cloudflare R2 in <Link href="/settings/storage" className="underline underline-offset-2">Settings › Storage</Link>.
      </p>
    );
  }
  return (
    <section
      aria-label="Attachments"
      onDragOver={(e) => {
        if (!enabled) return;
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        if (!enabled) return;
        e.preventDefault();
        setDrag(false);
        void upload(filesFromEvent(e));
      }}
      onPaste={(e) => {
        const list = filesFromEvent(e);
        if (enabled && list.length) {
          e.preventDefault();
          void upload(list);
        }
      }}
      className={cn("rounded-lg", drag && "ring-2 ring-primary/40")}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-muted-foreground uppercase">Files{visible?.length ? ` · ${visible.length}` : ""}</h3>
        {enabled ? (
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <Checkbox checked={original} onChange={setOriginal} /> Original quality
            </label>
            <Button size="sm" variant="ghost" loading={busy} onClick={() => input.current?.click()}><Upload /> Attach</Button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              aria-label="Choose files to attach"
              onChange={(e) => {
                void upload(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </div>
        ) : null}
      </div>
      {visible === null ? (
        <Skeleton className="h-16 w-full" />
      ) : visible.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-3 text-[12.5px] text-muted-foreground">Drop, paste (Ctrl+V) or attach images, PDFs and documents. Up to 25 MB each.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {visible.map((f) => (
            <li key={f.id} className="group relative overflow-hidden rounded-md border">
              <button type="button" className="block w-full text-left" onClick={() => void openFile(f)} aria-label={`Open ${f.name}`}>
                {f.kind === "image" ? (
                  <FileImage fileId={f.id} variant={f.thumbKey ? "thumb" : "full"} className="h-24 w-full object-cover" />
                ) : (
                  <div className="flex h-24 items-center justify-center bg-muted/50"><FileText className="size-6 text-muted-foreground" /></div>
                )}
                <div className="px-2 py-1.5">
                  <p className="truncate text-[12px] font-medium">{f.name}</p>
                  <p className="text-[11px] text-muted-foreground">{formatBytes(f.bytes)}{savedLabel(f) ? ` · ${savedLabel(f)}` : ""}</p>
                </div>
              </button>
              <Button size="icon-sm" variant="ghost" aria-label={`Delete ${f.name}`} className="absolute top-1 right-1 bg-background/80 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => void remove(f)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
