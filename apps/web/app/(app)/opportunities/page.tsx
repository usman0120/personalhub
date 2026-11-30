"use client";

import { useMemo } from "react";
import { Briefcase } from "lucide-react";
import { daysUntil, OPPORTUNITY_STATUSES, type Item, type Opportunity } from "@personalhub/shared";
import { useLive } from "@/lib/data/hooks";
import { updateItem } from "@/lib/data/repos";
import { useUi } from "@/components/shell/UiProvider";
import { shortDate, toastError, useNow } from "@/lib/ui";
import { cn, Select } from "@/components/ui/primitives";
import { EmptyState, ListSkeleton, PageHeader } from "@/components/ui/states";
import { OPP_STATUS_LABEL } from "@/components/item/OpportunityFields";

function Deadline({ ms, now }: { ms?: number | null; now: number }) {
  if (!ms) return <span className="text-muted-foreground">—</span>;
  const days = daysUntil(ms, now, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const label = days < 0 ? "passed" : days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  return (
    <span className={cn("tabular-nums", days >= 0 && days <= 3 ? "font-medium text-destructive" : days < 0 ? "text-muted-foreground line-through" : "")}>
      {shortDate(ms)} <span className="text-muted-foreground">· {label}</span>
    </span>
  );
}

/** §6.4 Opportunities: a simple list grouped by status with a deadline column (no custom columns). */
export default function OpportunitiesPage() {
  const { docs, loaded } = useLive("items");
  const { openItem } = useUi();
  const now = useNow();
  const groups = useMemo(() => {
    const opps = (docs as Item[]).filter((i) => i.kind === "opportunity");
    return OPPORTUNITY_STATUSES.map((status) => ({
      status,
      items: opps
        .filter((i) => (i.opportunity?.status ?? "saved") === status)
        .sort((a, b) => (a.opportunity?.deadline ?? Infinity) - (b.opportunity?.deadline ?? Infinity)),
    })).filter((g) => g.items.length);
  }, [docs]);
  const setStatus = (i: Item, status: Opportunity["status"]) =>
    void updateItem(i.id, { opportunity: { type: "other", ...(i.opportunity ?? {}), status } }).catch(toastError);

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Opportunities" subtitle="Jobs, internships, freelance leads, programs and scholarships, by status." />
      {!loaded ? <ListSkeleton rows={6} /> : !groups.length ? (
        <EmptyState
          className="flex-1"
          icon={<Briefcase />}
          title="No opportunities yet"
          help="opportunities"
          description="Set an item's kind to Opportunity (or accept the AI's suggestion) to track its deadline and status here."
        />
      ) : (
        <div className="space-y-6 px-4 py-4 md:px-6">
          {groups.map((g) => (
            <section key={g.status} aria-label={OPP_STATUS_LABEL[g.status]}>
              <h2 className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">{OPP_STATUS_LABEL[g.status]} · {g.items.length}</h2>
              <ul className="divide-y rounded-lg border">
                {g.items.map((i) => (
                  <li key={i.id} className="grid items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px] sm:grid-cols-[1fr_200px_140px]">
                    <button type="button" className="min-w-0 text-left" onClick={() => openItem(i.id)}>
                      <span className="block truncate font-medium">{i.title}</span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {[i.opportunity?.organisation, i.opportunity?.type, i.opportunity?.remote ? "remote" : i.opportunity?.location, i.opportunity?.nextStep].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                    <Deadline ms={i.opportunity?.deadline} now={now} />
                    <Select aria-label={`Status of ${i.title}`} value={i.opportunity?.status ?? "saved"} onChange={(e) => setStatus(i, e.target.value as Opportunity["status"])} className="h-8 text-[13px]">
                      {OPPORTUNITY_STATUSES.map((s) => <option key={s} value={s}>{OPP_STATUS_LABEL[s]}</option>)}
                    </Select>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
