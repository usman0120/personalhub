import type { Account, Item, NotificationSettings, Task } from "./schemas/entities";

/** Local calendar parts of `ms` in an IANA time zone. */
export function zonedParts(ms: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    ymd: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
    weekday: get("weekday"),
  };
}

/** Whole local days from `now` to `target` (0 = same local day, 1 = tomorrow…). */
export function daysUntil(target: number, now: number, timeZone: string): number {
  const a = Date.parse(zonedParts(now, timeZone).ymd);
  const b = Date.parse(zonedParts(target, timeZone).ymd);
  return Math.round((b - a) / 86_400_000);
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** True inside quiet hours (handles ranges that cross midnight). */
export function inQuietHours(now: number, timeZone: string, quiet: NotificationSettings["quietHours"]): boolean {
  if (!quiet) return false;
  const m = zonedParts(now, timeZone).minutes;
  const s = toMin(quiet.start);
  const e = toMin(quiet.end);
  return s === e ? false : s < e ? m >= s && m < e : m >= s || m < e;
}

/** Open tasks whose reminder time has passed and that haven't been notified yet. */
export function dueReminders(tasks: Task[], now: number): Task[] {
  return tasks.filter((t) => !t.isDeleted && t.status !== "done" && t.remindAt && t.remindAt <= now && !t.notifiedAt);
}

/** Accounts renewing in exactly 7 or 1 local days (§4.2). */
export function renewalAlerts(accounts: Account[], now: number, timeZone: string): Array<{ account: Account; days: 7 | 1 }> {
  const out: Array<{ account: Account; days: 7 | 1 }> = [];
  for (const a of accounts) {
    if (a.isDeleted || !a.renewalDate || a.status === "closed") continue;
    const d = daysUntil(a.renewalDate, now, timeZone);
    if (d === 7 || d === 1) out.push({ account: a, days: d });
  }
  return out;
}

export interface Briefing {
  title: string;
  body: string;
  counts: { today: number; overdue: number; inbox: number; renewals: number };
}

/** Daily briefing text: today's tasks, overdue, inbox count, renewals in the next 7 days. */
export function buildBriefing(input: { tasks: Task[]; inboxCount: number; accounts: Account[] }, now: number, timeZone: string): Briefing {
  const open = input.tasks.filter((t) => !t.isDeleted && t.status !== "done" && t.due);
  const today = open.filter((t) => daysUntil(t.due!, now, timeZone) === 0);
  const overdue = open.filter((t) => daysUntil(t.due!, now, timeZone) < 0);
  const renewals = input.accounts.filter((a) => !a.isDeleted && a.renewalDate && a.status !== "closed" && (() => {
    const d = daysUntil(a.renewalDate!, now, timeZone);
    return d >= 0 && d <= 7;
  })());
  const parts: string[] = [];
  if (today.length) parts.push(`${today.length} due today: ${today.slice(0, 3).map((t) => t.title).join(", ")}${today.length > 3 ? "…" : ""}`);
  if (overdue.length) parts.push(`${overdue.length} overdue`);
  if (input.inboxCount) parts.push(`${input.inboxCount} in Inbox`);
  if (renewals.length) parts.push(`${renewals.length} renewal${renewals.length === 1 ? "" : "s"} this week`);
  return {
    title: "Good morning — your day",
    body: parts.length ? parts.join(" · ") : "Nothing due today. Inbox is clear.",
    counts: { today: today.length, overdue: overdue.length, inbox: input.inboxCount, renewals: renewals.length },
  };
}

export const isSundayIn = (now: number, timeZone: string) => zonedParts(now, timeZone).weekday === "Sun";

/** Open opportunities whose deadline is in exactly 3 or 1 local days (§4.2). */
export function opportunityAlerts(items: Item[], now: number, timeZone: string): Array<{ item: Item; days: 3 | 1 }> {
  const out: Array<{ item: Item; days: 3 | 1 }> = [];
  for (const i of items) {
    const o = i.opportunity;
    if (i.isDeleted || i.kind !== "opportunity" || !o?.deadline || ["rejected", "closed", "offer"].includes(o.status)) continue;
    const d = daysUntil(o.deadline, now, timeZone);
    if (d === 3 || d === 1) out.push({ item: i, days: d });
  }
  return out;
}

/** Open opportunities closing within `days` (for the weekly review and Home). */
export function closingSoon(items: Item[], now: number, days = 7): Item[] {
  return items
    .filter((i) => !i.isDeleted && i.kind === "opportunity" && i.opportunity?.deadline && !["rejected", "closed", "offer"].includes(i.opportunity.status))
    .filter((i) => i.opportunity!.deadline! >= now - 86_400_000 && i.opportunity!.deadline! <= now + days * 86_400_000)
    .sort((a, b) => a.opportunity!.deadline! - b.opportunity!.deadline!);
}
