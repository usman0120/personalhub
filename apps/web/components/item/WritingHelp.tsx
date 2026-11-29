"use client";

import { useState, type RefObject } from "react";
import { toast } from "sonner";
import { Languages, ListChecks, Mail, Minimize2, Sparkles, Wand2, Briefcase } from "lucide-react";
import { wordDiff, type Item } from "@personalhub/shared";
import { api, errorMessage } from "@/lib/api/client";
import { createDoc } from "@/lib/data/repos";
import { Button, Checkbox, cn } from "@/components/ui/primitives";
import { Dialog, Menu, MenuItem } from "@/components/ui/overlay";

type Action = "improve" | "shorten" | "professional" | "translate" | "tasks" | "reply";
const LABEL: Record<Action, string> = {
  improve: "Improve writing", shorten: "Shorten", professional: "Make professional", translate: "Translate EN ↔ UR",
  tasks: "Turn into tasks", reply: "Draft a reply / cover note",
};

interface Proposal { action: Action; before: string; after: string; range: [number, number] | null }

/**
 * Writing help for a note (§6.5): works on the selected text, or the whole note when nothing is
 * selected. Results are shown as a diff with Accept / Discard; nothing is overwritten silently.
 */
export function WritingHelp({ item, note, setNote, textarea }: { item: Item; note: string; setNote: (v: string) => void; textarea: RefObject<HTMLTextAreaElement | null> }) {
  const [busy, setBusy] = useState<Action | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [tasks, setTasks] = useState<Array<{ title: string; due?: string; pick: boolean }> | null>(null);

  const run = async (action: Action) => {
    const el = textarea.current;
    const sel = el && el.selectionEnd > el.selectionStart ? ([el.selectionStart, el.selectionEnd] as [number, number]) : null;
    const text = (sel ? note.slice(sel[0], sel[1]) : note).trim() || (action === "reply" ? item.title : "");
    if (!text) return void toast.error("Write something first, or select text in the note");
    setBusy(action);
    try {
      if (action === "tasks") {
        const r = await api<{ tasks: Array<{ title: string; due?: string }> }>("/api/ai/write", { body: { itemId: item.id, action, text: text.slice(0, 8000) } });
        if (!r.tasks.length) return void toast.info("No clear tasks in that text");
        setTasks(r.tasks.map((t) => ({ ...t, pick: true })));
      } else {
        const r = await api<{ text: string }>("/api/ai/write", { body: { itemId: item.id, action, text: text.slice(0, 8000) } });
        // A reply is new text appended under the note rather than a rewrite of it.
        setProposal(action === "reply"
          ? { action, before: "", after: r.text, range: [note.length, note.length] }
          : { action, before: sel ? note.slice(sel[0], sel[1]) : note, after: r.text, range: sel });
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const accept = () => {
    if (!proposal) return;
    const [a, b] = proposal.range ?? [0, note.length];
    const insert = proposal.action === "reply" ? `${note.trim() ? "\n\n" : ""}**Draft reply**\n\n${proposal.after}` : proposal.after;
    setNote(note.slice(0, a) + insert + note.slice(b));
    setProposal(null);
    toast.success("Applied to the note");
  };
  const createTasks = async () => {
    const picked = (tasks ?? []).filter((t) => t.pick);
    for (const t of picked) {
      const due = t.due && !Number.isNaN(Date.parse(t.due)) ? Date.parse(t.due) : null;
      await createDoc("tasks", {
        title: t.title.slice(0, 300), status: "todo", due, dueHasTime: false, priority: 2, projectId: item.projectId, itemId: item.id,
        areaId: item.areaId, source: "ai", completedAt: null, remindAt: null, notifiedAt: null, isDeleted: false, deletedAt: null,
      });
    }
    setTasks(null);
    toast.success(`${picked.length} task${picked.length === 1 ? "" : "s"} created`);
  };

  const icons: Record<Action, typeof Wand2> = { improve: Wand2, shorten: Minimize2, professional: Sparkles, translate: Languages, tasks: ListChecks, reply: item.kind === "opportunity" ? Briefcase : Mail };
  return (
    <>
      <Menu trigger={<Button size="sm" variant="ghost" loading={Boolean(busy)} aria-label="Writing help">{!busy ? <Wand2 /> : null} Writing help</Button>}>
        {(Object.keys(LABEL) as Action[]).map((a) => {
          const Icon = icons[a];
          return <MenuItem key={a} icon={<Icon />} onSelect={() => void run(a)}>{a === "reply" && item.kind === "opportunity" ? "Draft a cover note" : LABEL[a]}</MenuItem>;
        })}
      </Menu>

      <Dialog
        open={Boolean(proposal)}
        onOpenChange={(o) => !o && setProposal(null)}
        title={proposal ? LABEL[proposal.action] : ""}
        description={proposal?.range && proposal.action !== "reply" ? "Applies to the selected text only." : proposal?.action === "reply" ? "Added below your note." : "Applies to the whole note."}
        footer={<><Button variant="ghost" onClick={() => setProposal(null)}>Discard</Button><Button variant="primary" onClick={accept}>Accept</Button></>}
      >
        <div className="max-h-[50vh] overflow-y-auto rounded-md border bg-muted/30 p-3 text-[13px] leading-relaxed whitespace-pre-wrap" aria-label="Proposed change">
          {proposal
            ? wordDiff(proposal.before, proposal.after).map((p, i) => (
                <span key={i} className={cn(p.type === "add" && "rounded-sm bg-success/15 text-foreground", p.type === "del" && "rounded-sm bg-destructive/10 text-muted-foreground line-through")}>{p.text}</span>
              ))
            : null}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(tasks)}
        onOpenChange={(o) => !o && setTasks(null)}
        title="Create tasks"
        description="Linked to this item. Untick any you don't want."
        footer={<><Button variant="ghost" onClick={() => setTasks(null)}>Discard</Button><Button variant="primary" disabled={!tasks?.some((t) => t.pick)} onClick={() => void createTasks()}>Create</Button></>}
      >
        <ul className="space-y-2">
          {tasks?.map((t, i) => (
            <li key={i}>
              <label className="flex items-start gap-2 text-[13px]">
                <Checkbox checked={t.pick} onChange={(v) => setTasks((ts) => ts!.map((x, j) => (j === i ? { ...x, pick: v } : x)))} />
                <span>{t.title}{t.due ? <span className="text-muted-foreground"> · {t.due}</span> : null}</span>
              </label>
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
