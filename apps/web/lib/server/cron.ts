import "server-only";
import { timingSafeEqual } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import {
  AccountSchema, buildBriefing, closingSoon, DEFAULT_NOTIFICATION_SETTINGS, dueReminders, isSundayIn, ItemSchema,
  opportunityAlerts, renewalAlerts, TaskSchema, type Account, type Item, type NotificationSettings, type Task,
} from "@personalhub/shared";
import { adminAuth, fromAdmin } from "@/lib/firebase/admin";
import { fail, ownerEmails, userRef } from "@/lib/api/server";
import { pushToOwner } from "@/lib/server/notify";
import { loadItem, loadSettings } from "@/lib/server/items";
import { suggestForItem } from "@/lib/ai/suggest";
import { aiDigest, loadDigestFacts } from "@/lib/ai/digest";
import { backupsEnabled, runBackup } from "@/lib/server/backup";

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; anything else is refused. */
export function requireCron(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got);
  const b = Buffer.from(secret);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) throw fail("UNAUTHENTICATED", "Invalid cron secret");
}

/** uids of the allow-listed owners that exist in Firebase Auth. */
export async function ownerUids(): Promise<string[]> {
  const out: string[] = [];
  for (const email of ownerEmails()) {
    const u = await adminAuth().getUserByEmail(email).catch(() => null);
    if (u) out.push(u.uid);
  }
  return out;
}

async function load(uid: string) {
  const user = (await userRef(uid).get()).data() ?? {};
  const n: NotificationSettings = { ...DEFAULT_NOTIFICATION_SETTINGS, ...(user.settings?.notifications ?? {}) };
  const tz: string = user.timezone || "Asia/Karachi";
  return { n, tz };
}

async function openTasks(uid: string): Promise<Task[]> {
  const snap = await userRef(uid).collection("tasks").where("isDeleted", "==", false).get();
  return snap.docs
    .map((d) => TaskSchema.safeParse({ id: d.id, ...fromAdmin<object>(d.data()) }))
    .filter((r) => r.success)
    .map((r) => r.data!)
    .filter((t) => t.status !== "done");
}

/** Sends due task reminders and stamps `notifiedAt` (idempotent; quiet hours leave them for later). */
export async function sendReminders(uid: string, now = Date.now(), tasks?: Task[]) {
  const { n } = await load(uid);
  if (!n.taskReminders) return 0;
  let sent = 0;
  for (const t of dueReminders(tasks ?? (await openTasks(uid)), now).slice(0, 20)) {
    const r = await pushToOwner(uid, { title: "Reminder", body: t.title, link: `/tasks?task=${t.id}`, tag: `task-${t.id}` }, { now });
    if (r === null) break; // quiet hours
    await userRef(uid).collection("tasks").doc(t.id).update({ notifiedAt: Timestamp.fromMillis(now), updatedAt: FieldValue.serverTimestamp() });
    sent++;
  }
  return sent;
}

/** The single daily Vercel Cron run (Hobby allows daily jobs only): reminders, renewals, briefing, weekly review. */
export async function dailyRun(uid: string, now = Date.now()) {
  const { n, tz } = await load(uid);
  const tasks = await openTasks(uid);
  const result = { reminders: await sendReminders(uid, now, tasks), renewals: 0, briefing: false, weekly: false };
  const accSnap = await userRef(uid).collection("accounts").where("isDeleted", "==", false).get();
  const accounts: Account[] = accSnap.docs
    .map((d) => AccountSchema.safeParse({ id: d.id, ...fromAdmin<object>(d.data()) }))
    .filter((r) => r.success)
    .map((r) => r.data!);
  if (n.renewals) {
    for (const { account, days } of renewalAlerts(accounts, now, tz)) {
      const ok = await pushToOwner(uid, { title: `Renewal ${days === 1 ? "tomorrow" : "in 7 days"}`, body: account.service, link: `/accounts?id=${account.id}`, tag: `renew-${account.id}` }, { now });
      if (ok !== null) result.renewals++;
    }
  }
  // §6.4: opportunity deadlines 3 days and 1 day ahead (same switch as renewals).
  const oppSnap = await userRef(uid).collection("items").where("kind", "==", "opportunity").where("isDeleted", "==", false).get();
  const opportunities: Item[] = oppSnap.docs
    .map((d) => ItemSchema.safeParse({ id: d.id, ...fromAdmin<object>(d.data()) }))
    .filter((r) => r.success)
    .map((r) => r.data!);
  if (n.renewals) {
    for (const { item, days } of opportunityAlerts(opportunities, now, tz)) {
      const sent = await pushToOwner(uid, { title: `Deadline ${days === 1 ? "tomorrow" : "in 3 days"}`, body: `${item.title}${item.opportunity?.organisation ? ` · ${item.opportunity.organisation}` : ""}`, link: `/item/${item.id}`, tag: `opp-${item.id}` }, { now });
      if (sent !== null) result.renewals++;
    }
  }
  if (n.briefing) {
    const inbox = await userRef(uid).collection("items").where("status", "==", "inbox").where("isDeleted", "==", false).count().get();
    const b = buildBriefing({ tasks, inboxCount: inbox.data().count, accounts }, now, tz);
    let body = b.body;
    // §6.7: optional AI paragraph about yesterday; the counts line stays as the fallback.
    if (n.aiSummary) {
      const settings = await loadSettings(uid);
      const { aiFacts } = await loadDigestFacts(uid, settings, "day", now, tz);
      const d = await aiDigest(uid, settings, aiFacts).catch(() => null);
      if (d?.ai) body = d.text;
    }
    result.briefing = (await pushToOwner(uid, { title: b.title, body, link: "/", tag: "briefing" }, { now })) !== null;
  }
  if (n.weeklyReview && isSundayIn(now, tz)) {
    const soon = closingSoon(opportunities, now, 7).length;
    const body = `Ten minutes to clear the Inbox and plan the week.${soon ? ` ${soon} opportunit${soon === 1 ? "y closes" : "ies close"} in the next 7 days.` : ""}`;
    result.weekly = (await pushToOwner(uid, { title: "Weekly review", body, link: "/review", tag: "weekly" }, { now })) !== null;
  }
  // §8.3: weekly automatic backup to R2 on Sundays (keeps the newest 8).
  let backup = false;
  if (isSundayIn(now, tz) && backupsEnabled()) {
    const last = ((await userRef(uid).get()).data()?.backup?.lastAt ?? 0) as number;
    if (now - last > 20 * 3_600_000) backup = await runBackup(uid, now).then(() => true, () => false);
  }
  // Smart capture queue (§6.8): up to 20 pending items per run, inside the normal AI budget.
  const pending = await userRef(uid).collection("items").where("ai.status", "==", "pending").limit(20).get();
  let enriched = 0;
  if (!pending.empty) {
    const settings = await loadSettings(uid);
    if (settings.ai.enabled) {
      for (const d of pending.docs) {
        const item = await loadItem(uid, d.id);
        if (!item || item.isDeleted) continue;
        const ok = await suggestForItem(uid, item, settings).then(() => true, (e: { code?: string }) => e?.code !== "RATE_LIMITED");
        if (!ok) break;
        enriched++;
      }
    }
  }
  await userRef(uid).set({ lastCronAt: FieldValue.serverTimestamp() }, { merge: true });
  return { ...result, enriched, backup };
}
