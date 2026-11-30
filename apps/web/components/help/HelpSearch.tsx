"use client";

import Link from "next/link";
import MiniSearch from "minisearch";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/primitives";

export interface HelpSectionLite { id: number; topic: string; topicTitle: string; heading: string; anchor: string; text: string }

/** Search over every Help section (MiniSearch, in the browser; the index is built at page load). */
export function HelpSearch({ sections }: { sections: HelpSectionLite[] }) {
  const [q, setQ] = useState("");
  const index = useMemo(() => {
    const ms = new MiniSearch<HelpSectionLite>({
      fields: ["heading", "topicTitle", "text"],
      storeFields: ["topic", "topicTitle", "heading", "anchor", "text"],
      searchOptions: { boost: { heading: 3, topicTitle: 2 }, prefix: true, fuzzy: 0.2 },
    });
    ms.addAll(sections);
    return ms;
  }, [sections]);
  const hits = useMemo(() => (q.trim().length > 1 ? index.search(q).slice(0, 8) : []), [index, q]);
  const snippet = (text: string) => {
    const plain = text.replace(/[`*_#>|]/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
    const word = q.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    const at = Math.max(0, plain.toLowerCase().indexOf(word) - 40);
    return `${at ? "…" : ""}${plain.slice(at, at + 140)}…`;
  };
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search help (e.g. reminder, operators, 2FA)" aria-label="Search help" className="h-10 pl-8 text-[13.5px]" />
      {q.trim().length > 1 ? (
        <div role="region" aria-label="Help search results" className="absolute inset-x-0 top-full z-20 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border bg-popover shadow-lg">
          {hits.length ? (
            <ul className="divide-y">
              {hits.map((h) => (
                <li key={h.id}>
                  <Link href={`/help/${h.topic}${h.anchor ? `#${h.anchor}` : ""}`} onClick={() => setQ("")} className="block px-3 py-2 hover:bg-accent/50">
                    <span className="block text-[13px] font-medium">{h.heading}{h.heading !== h.topicTitle ? <span className="font-normal text-muted-foreground"> · {h.topicTitle}</span> : null}</span>
                    <span className="line-clamp-2 block text-[12px] text-muted-foreground">{snippet(h.text as string)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-3 text-[13px] text-muted-foreground">No results. Try another word, or browse the topics.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
