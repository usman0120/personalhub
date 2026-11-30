"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarCheck, Sparkles } from "lucide-react";
import { digestDraft, digestFacts, type Item, type Task } from "@personalhub/shared";
import { useHub } from "@/components/providers/HubProvider";
import { useAreaMap, useLive } from "@/lib/data/hooks";
import { useUi } from "@/components/shell/UiProvider";
import { api } from "@/lib/api/client";
import { shortDate, toastError, useNow } from "@/lib/ui";
import { Button } from "@/components/ui/primitives";
import { ListSkeleton, PageHeader } from "@/components/ui/states";

type Row = { id: string; title: string; meta?: string };

function Block({ title, rows, empty, onOpen, href }: { title: string; rows: Row[]; empty: string; onOpen?: (id: string) => void; href?: (id: string) => string }) {
  return (
    <section aria-label={title}>
      <h2 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title} · {rows.length}</h2>
      {!rows.length ? <p className="rounded-lg border border-dashed px-3 py-2.5 text-[13px] text-muted-foreground">{empty}</p> : (
        <ul className="divide-y rounded-lg border">
          {rows.slice(0, 12).map((r) => (
            <li key={r.id}>
              {href ? (
                <Link href={href(r.id)} className="flex min-h-11 items-center gap-2 px-3 py-2 text-[13px] hover:bg-accent/50">
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  {r.meta ? <span className="shrink-0 text-[11.5px] text-muted-foreground">{r.meta}</span> : null}
                </Link>
              ) : (
                <button type="button" onClick={() => onOpen?.(r.id)} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-[13px] hover:bg-accent/50">
                  <span className="min-w-0 flex-1 truncate">{r.title}</span>
                  {r.meta ? <span className="shrink-0 text-[11.5px] text-muted-foreground">{r.meta}</span> : null}
                </button>
              )}
            </li>
          ))}
          {rows.length > 12 ? <li className="px-3 py-2 text-[12px] text-muted-foreground">and {rows.length - 12} more</li> : null}
        </ul>
      )}
    </section>
  );
}

/**
 * Weekly review (§6.7): the last 7 days at a glance from local data (works offline), plus an optional
 * AI "week in review" paragraph written on request. Linked from the Sunday notification.
 */
export default function ReviewPage() {
  const { docs: items, loaded } = useLive("items");
  const { docs: tasks } = useLive("tasks");
  const areas = useAreaMap();
  const { profile } = useHub();
  const { openItem } = useUi();
  const now = useNow();
  const tz = profile?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const facts = useMemo(
    () => digestFacts({ items: items as Item[], tasks: tasks as Task[], areaName: (id) => areas.get(id)?.name }, "week", now, tz),
    [items, tasks, areas, now, tz],
  );
  const [ai, setAi] = useState<{ text: string; ai: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const write = async () => {
    setBusy(true);
    try {
      setAi(await api<{ text: string; ai: boolean }>("/api/ai/digest", { body: { period: "week" } }));
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Weekly review"
        subtitle="The last 7 days: what you saved, finished and what needs you next."
        actions={<Button size="sm" onClick={() => void write()} loading={busy}><Sparkles className="size-3.5" />Write my week in review</Button>}
      />
      {!loaded ? <ListSkeleton rows={6} /> : (
        <div className="space-y-6 px-4 py-4 md:px-6">
          <section aria-label="Week in review" className="rounded-lg border bg-muted/30 p-3.5">
            <h2 className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold">
              <CalendarCheck className="size-4" />Week in review
              {ai?.ai ? <span className="text-[11px] font-normal text-muted-foreground">· written by AI</span> : null}
            </h2>
            <p className="text-[13.5px] leading-relaxed">{ai?.text ?? digestDraft(facts)}</p>
            {facts.topTags.length ? (
              <p className="mt-2 text-[12px] text-muted-foreground">Top tags: {facts.topTags.map(([t, n]) => `${t} (${n})`).join(", ")}</p>
            ) : null}
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <Block title="Saved this week" rows={facts.saved.map((s) => ({ id: s.id, title: s.title, meta: s.kind }))} empty="Nothing saved in the last 7 days." onOpen={openItem} />
            <Block title="Finished" rows={facts.done} empty="No tasks finished this week." href={(id) => `/tasks?task=${id}`} />
            <Block title="Overdue" rows={facts.overdue} empty="Nothing overdue." href={(id) => `/tasks?task=${id}`} />
            <Block title="Closing in 7 days" rows={facts.closing.map((c) => ({ id: c.id, title: c.title, meta: shortDate(c.deadline) }))} empty="No opportunity deadlines this week." onOpen={openItem} />
          </div>
          <p className="text-[13px] text-muted-foreground">
            {facts.inbox ? <>Next step: <Link href="/inbox" className="text-foreground underline underline-offset-2">clear {facts.inbox} item{facts.inbox === 1 ? "" : "s"} in the Inbox</Link>, then plan the week in <Link href="/tasks" className="text-foreground underline underline-offset-2">Tasks</Link>.</> : <>Inbox is clear. Plan the week in <Link href="/tasks" className="text-foreground underline underline-offset-2">Tasks</Link>.</>}
          </p>
        </div>
      )}
    </div>
  );
}
