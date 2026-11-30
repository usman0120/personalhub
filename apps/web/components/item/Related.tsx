"use client";

import { useMemo } from "react";
import { Link2, Sparkles } from "lucide-react";
import type { Item } from "@personalhub/shared";
import { useLive } from "@/lib/data/hooks";
import { stores } from "@/lib/data/repos";
import { relatedTo } from "@/lib/ai/semantic";
import { useUi } from "@/components/shell/UiProvider";
import { shortDate } from "@/lib/ui";
import { ItemIcon } from "./bits";

/** "Related in your hub" (§6.6): items linked by hand/Assistant, then the top 3 by meaning. */
export function Related({ item }: { item: Item }) {
  const { docs: vectors } = useLive("embeddings");
  const { openItem } = useUi();
  const rows = useMemo(() => {
    const linked = (item.related ?? []).map((id) => stores.items.get(id) as Item | undefined).filter((i): i is Item => Boolean(i && !i.isDeleted));
    const similar = relatedTo(item.id, 3)
      .filter((r) => !item.related?.includes(r.id))
      .map((r) => ({ item: stores.items.get(r.id) as Item | undefined, score: r.score }))
      .filter((r): r is { item: Item; score: number } => Boolean(r.item));
    return [...linked.map((i) => ({ item: i, score: null as number | null })), ...similar];
    // vectors: recompute when embeddings sync
  }, [item.id, item.related, vectors]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows.length) return null;
  return (
    <section aria-label="Related in your hub">
      <h3 className="mb-1.5 text-xs font-medium text-muted-foreground uppercase">Related in your hub</h3>
      <ul className="divide-y rounded-lg border">
        {rows.map(({ item: r, score }) => (
          <li key={r.id}>
            <button type="button" onClick={() => openItem(r.id)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-accent/50">
              <ItemIcon item={r} />
              <span className="min-w-0 flex-1 truncate text-[13px]">{r.title}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">
                {score === null ? <><Link2 className="mr-0.5 inline size-3" />linked</> : <><Sparkles className="mr-0.5 inline size-3" />{Math.round(score * 100)}%</>} · {shortDate(r.capturedAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
