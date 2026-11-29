"use client";

import { OPPORTUNITY_STATUSES, OPPORTUNITY_TYPES, type Item, type Opportunity } from "@personalhub/shared";
import { updateItem } from "@/lib/data/repos";
import { fromDateInput, toDateInput, toastError } from "@/lib/ui";
import { Checkbox, Field, Input, Select } from "@/components/ui/primitives";

export const OPP_STATUS_LABEL: Record<Opportunity["status"], string> = {
  saved: "Saved", applying: "Applying", applied: "Applied", interview: "Interview", offer: "Offer", rejected: "Rejected", closed: "Closed",
};

/** Editor for an opportunity's organisation, type, deadline, location, status and next step (§6.4). */
export function OpportunityFields({ item }: { item: Item }) {
  const o: Opportunity = { type: "other", status: "saved", ...(item.opportunity ?? {}) };
  const save = (patch: Partial<Opportunity>) => void updateItem(item.id, { opportunity: { ...o, ...patch } }).catch(toastError);
  return (
    <section className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2" aria-label="Opportunity">
      <Field label="Organisation">
        <Input defaultValue={o.organisation ?? ""} maxLength={120} onBlur={(e) => e.target.value !== (o.organisation ?? "") && save({ organisation: e.target.value.trim() })} />
      </Field>
      <Field label="Type">
        <Select value={o.type} onChange={(e) => save({ type: e.target.value as Opportunity["type"] })}>
          {OPPORTUNITY_TYPES.map((t) => <option key={t} value={t}>{t[0]!.toUpperCase() + t.slice(1)}</option>)}
        </Select>
      </Field>
      <Field label="Deadline">
        <Input type="date" value={toDateInput(o.deadline ?? null)} onChange={(e) => save({ deadline: e.target.value ? fromDateInput(e.target.value, true) : null })} />
      </Field>
      <Field label="Status">
        <Select value={o.status} onChange={(e) => save({ status: e.target.value as Opportunity["status"] })}>
          {OPPORTUNITY_STATUSES.map((s) => <option key={s} value={s}>{OPP_STATUS_LABEL[s]}</option>)}
        </Select>
      </Field>
      <Field label="Location">
        <div className="flex items-center gap-3">
          <Input defaultValue={o.location ?? ""} maxLength={120} placeholder="Lahore, PK" onBlur={(e) => e.target.value !== (o.location ?? "") && save({ location: e.target.value.trim() })} />
          <label className="flex shrink-0 items-center gap-1.5 text-[13px]"><Checkbox checked={Boolean(o.remote)} onChange={(v) => save({ remote: v })} /> Remote</label>
        </div>
      </Field>
      <Field label="Next step">
        <Input defaultValue={o.nextStep ?? ""} maxLength={300} placeholder="Send CV by Friday" onBlur={(e) => e.target.value !== (o.nextStep ?? "") && save({ nextStep: e.target.value.trim() })} />
      </Field>
      <p className="text-[12px] text-muted-foreground sm:col-span-2">Deadline reminders go out 3 days and 1 day before (Settings › Notifications › Account renewals).</p>
    </section>
  );
}
