import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import {
  digestDraft, digestFacts, ItemSchema, TaskSchema, WriteResultSchema,
  type DigestFacts, type Item, type Settings, type Task,
} from "@personalhub/shared";
import { fromAdmin } from "@/lib/firebase/admin";
import { userRef } from "@/lib/api/server";
import { runJsonTask } from "./run";

const DAY = 86_400_000;

/** Items captured in the last 8 days plus Inbox items, and all live tasks (one owner, small sets). */
async function loadRecent(uid: string, now: number): Promise<{ items: Item[]; tasks: Task[] }> {
  const col = userRef(uid).collection("items");
  const [recent, inbox, tasks] = await Promise.all([
    col.where("capturedAt", ">=", Timestamp.fromMillis(now - 8 * DAY)).get(),
    col.where("status", "==", "inbox").where("isDeleted", "==", false).get(),
    userRef(uid).collection("tasks").where("isDeleted", "==", false).get(),
  ]);
  const items = new Map<string, Item>();
  for (const d of [...recent.docs, ...inbox.docs]) {
    const r = ItemSchema.safeParse({ id: d.id, ...fromAdmin<object>(d.data()) });
    if (r.success) items.set(d.id, r.data);
  }
  return {
    items: [...items.values()],
    tasks: tasks.docs.map((d) => TaskSchema.safeParse({ id: d.id, ...fromAdmin<object>(d.data()) })).filter((r) => r.success).map((r) => r.data!),
  };
}

/** Opportunities live in `items` too, but closingSoon needs the open ones whatever their capture date. */
async function loadOpportunities(uid: string): Promise<Item[]> {
  const snap = await userRef(uid).collection("items").where("kind", "==", "opportunity").where("isDeleted", "==", false).get();
  return snap.docs.map((d) => ItemSchema.safeParse({ id: d.id, ...fromAdmin<object>(d.data()) })).filter((r) => r.success).map((r) => r.data!);
}

export async function loadDigestFacts(uid: string, settings: Settings, period: "day" | "week", now: number, timeZone: string) {
  const [{ items, tasks }, opps] = await Promise.all([loadRecent(uid, now), loadOpportunities(uid)]);
  const all = [...new Map([...items, ...opps].map((i) => [i.id, i])).values()];
  const areaName = (id: string) => settings.areas.find((a) => a.id === id)?.name;
  const allowed = (i: Item) => settings.areas.find((a) => a.id === i.areaId)?.aiAllowed ?? true;
  return {
    facts: digestFacts({ items: all, tasks, areaName }, period, now, timeZone),
    /** What the AI may see: items in AI-off areas are left out entirely (§6.8). */
    aiFacts: digestFacts({ items: all.filter(allowed), tasks, areaName }, period, now, timeZone),
  };
}

const DIGEST_SYSTEM = `You write a short digest for the owner of a personal knowledge hub. Use only the facts given;
never invent items, numbers or deadlines. One paragraph, second person, friendly and plain, at most 70 words for a
day and 120 for a week. Mention the main themes of what was saved, what is due, and one suggested next step.
Output JSON {"text": "..."} only.`;

/**
 * The AI paragraph (§6.7). The deterministic draft is sent as the starting point, so a weak model
 * still produces something correct; on any AI failure the draft itself is returned.
 */
export async function aiDigest(uid: string, settings: Settings, f: DigestFacts): Promise<{ text: string; ai: boolean }> {
  const draft = digestDraft(f);
  if (!settings.ai.enabled) return { text: draft, ai: false };
  const compact = {
    period: f.period,
    saved: f.saved.slice(0, 25).map((s) => `${s.kind}: ${s.title}`),
    topTags: f.topTags, topAreas: f.topAreas,
    finishedTasks: f.done.slice(0, 10).map((t) => t.title),
    dueToday: f.dueToday.slice(0, 5).map((t) => t.title),
    overdue: f.overdue.length, inbox: f.inbox,
    closingSoon: f.closing.slice(0, 5).map((c) => c.title),
  };
  try {
    const { data } = await runJsonTask<{ text: string }>(uid, settings, "summarize", (m) => ({
      model: m,
      system: DIGEST_SYSTEM,
      user: [{ type: "text", text: `Facts: ${JSON.stringify(compact)}\n\nImprove this draft.\nText:\n${draft}` }],
      schema: WriteResultSchema,
      maxTokens: 400,
      timeoutMs: 20000,
    }));
    const text = data.text.trim().slice(0, 900);
    return text ? { text, ai: true } : { text: draft, ai: false };
  } catch {
    return { text: draft, ai: false };
  }
}
