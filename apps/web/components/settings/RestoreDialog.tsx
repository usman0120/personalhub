"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { previewBackupZip, restoreBackupZip } from "@/lib/data/backup";
import { errorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/overlay";

/**
 * Restore with a dry-run preview first (§8.3): counts per collection, how many would be overwritten
 * (same id) and how many added. Nothing is written until the owner presses Restore.
 */
export function RestoreDialog({ data, label, onClose }: { data: Uint8Array | null; label: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const preview = useMemo(() => {
    if (!data) return null;
    try {
      return { ok: true as const, value: previewBackupZip(data) };
    } catch (e) {
      return { ok: false as const, error: errorMessage(e) };
    }
  }, [data]);
  const restore = async () => {
    if (!data) return;
    setBusy(true);
    try {
      const counts = await restoreBackupZip(data, setProgress);
      toast.success(`Restored ${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", ")}`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      setProgress("");
    }
  };
  return (
    <Dialog
      open={Boolean(data)}
      onOpenChange={(o) => !o && !busy && onClose()}
      title="Restore preview"
      description={`${label}. This is a dry run: nothing changes until you press Restore.`}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!preview?.ok} onClick={() => void restore()}>Restore</Button>
        </>
      }
    >
      {!preview ? null : !preview.ok ? (
        <p role="alert" className="text-[13px] text-destructive">{preview.error}</p>
      ) : (
        <div className="space-y-2">
          <table className="w-full text-[13px]" aria-label="Restore preview">
            <thead>
              <tr className="text-left text-[11.5px] text-muted-foreground"><th className="py-1 font-medium">Collection</th><th className="font-medium">In backup</th><th className="font-medium">New</th><th className="font-medium">Overwrite</th></tr>
            </thead>
            <tbody className="tabular-nums">
              {preview.value.rows.map((r) => (
                <tr key={r.name} className="border-t">
                  <td className="py-1.5 capitalize">{r.name}</td>
                  <td>{r.valid}{r.inFile !== r.valid ? <span className="text-muted-foreground"> ({r.inFile - r.valid} invalid, skipped)</span> : null}</td>
                  <td>{r.added}</td>
                  <td>{r.overwrite}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[12px] text-muted-foreground">
            Items with the same id are replaced by the backup copy; nothing is deleted.{preview.value.settings ? " Areas and saved views are restored too." : ""}
          </p>
          {progress ? <p className="text-[12px]" aria-live="polite">{progress}</p> : null}
        </div>
      )}
    </Dialog>
  );
}
