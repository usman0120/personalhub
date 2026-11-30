import type { Item, Task } from "./schemas/entities";
import { closingSoon, daysUntil } from "./notify";

/** Deterministic facts behind the daily briefing summary and the weekly review (§6.7). */
export interface DigestFacts {
  period: "day" | "week";
  saved: Array<{ id: string; title: string; kind: Item["kind"]; areaId: string | null }>;
  byKind: Array<[string, number]>;
  topTags: Array<[string, number]>;
  topAreas: Array<[string, number]>;
  done: Array<{ id: string; title: string }>;
  dueToday: Array<{ id: string; title: string }>;
  overdue: Array<{ id: string; title: string }>;
  inbox: number;
  closing: Array<{ id: string; title: string; deadline: number }>;
}

const DAY = 86_400_000;

function counts(values: string[], n: number): Array<[string, number]> {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

/**
 * Facts for "yesterday" (period day: the previous local calendar day) or the last 7 days (week).
 * `areaName` maps area ids to names; unknown ids fall back to the id.
 */
export function digestFacts(
  input: { items: Item[]; tasks: Task[]; areaName?: (id: string) => string | undefined },
  period: "day" | "week",
  now: number,
  timeZone: string,
): DigestFacts {
  const inWindow = (ms: number | null | undefined) => {
    if (!ms || ms > now) return false;
    const d = daysUntil(ms, now, timeZone);
    return period === "day" ? d === -1 : d >= -7 && d <= 0 && ms >= now - 7 * DAY;
  };
  const live = input.items.filter((i) => !i.isDeleted);
  const saved = live.filter((i) => inWindow(i.capturedAt)).sort((a, b) => b.capturedAt - a.capturedAt);
  const tasks = input.tasks.filter((t) => !t.isDeleted);
  const open = tasks.filter((t) => t.status !== "done" && t.due);
  const name = (id: string) => input.areaName?.(id) ?? id;
  return {
    period,
    saved: saved.map((i) => ({ id: i.id, title: i.title, kind: i.kind, areaId: i.areaId })),
    byKind: counts(saved.map((i) => i.kind), 6),
    topTags: counts(saved.flatMap((i) => i.tags), 5),
    topAreas: counts(saved.filter((i) => i.areaId).map((i) => name(i.areaId!)), 3),
    done: tasks.filter((t) => t.status === "done" && inWindow(t.completedAt)).map((t) => ({ id: t.id, title: t.title })),
    dueToday: open.filter((t) => daysUntil(t.due!, now, timeZone) === 0).map((t) => ({ id: t.id, title: t.title })),
    overdue: open.filter((t) => daysUntil(t.due!, now, timeZone) < 0).map((t) => ({ id: t.id, title: t.title })),
    inbox: live.filter((i) => i.status === "inbox").length,
    closing: closingSoon(live, now, 7).map((i) => ({ id: i.id, title: i.title, deadline: i.opportunity!.deadline! })),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A plain-language paragraph from the facts; used as the AI draft and as the fallback without AI. */
export function digestDraft(f: DigestFacts): string {
  const when = f.period === "day" ? "yesterday" : "this week";
  const parts: string[] = [];
  if (f.saved.length) {
    const mostly = f.topTags[0] && f.topTags[0][1] > 1 ? `, mostly about ${f.topTags.slice(0, 2).map(([t]) => t).join(" and ")}` : f.topAreas[0] ? `, mostly in ${f.topAreas[0][0]}` : "";
    parts.push(`You saved ${plural(f.saved.length, "item")} ${when}${mostly}.`);
  } else parts.push(`You saved nothing ${when}.`);
  if (f.done.length) parts.push(`You finished ${plural(f.done.length, "task")}.`);
  const due = [f.dueToday.length ? `${plural(f.dueToday.length, "task")} ${f.dueToday.length === 1 ? "is" : "are"} due today` : "", f.overdue.length ? `${f.overdue.length} overdue` : ""].filter(Boolean);
  if (due.length) parts.push(`${due.join(" and ")}.`.replace(/^./, (c) => c.toUpperCase()));
  if (f.inbox) parts.push(`${plural(f.inbox, "item")} ${f.inbox === 1 ? "waits" : "wait"} in the Inbox.`);
  if (f.closing.length) parts.push(`${plural(f.closing.length, "opportunity", "opportunities")} ${f.closing.length === 1 ? "closes" : "close"} in the next 7 days.`);
  return parts.join(" ");
}
