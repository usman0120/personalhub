import "server-only";
import { createHash } from "node:crypto";
import { getMessaging } from "firebase-admin/messaging";
import { DEFAULT_NOTIFICATION_SETTINGS, inQuietHours, type NotificationSettings } from "@personalhub/shared";
import { adminApp } from "@/lib/firebase/admin";
import { userRef } from "@/lib/api/server";

export const devicesCol = (uid: string) => userRef(uid).collection("devices");
export const deviceId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 32);

export interface Push {
  title: string;
  body: string;
  /** Path opened when the notification is clicked. */
  link?: string;
  /** Same tag replaces an older notification (e.g. one briefing per day). */
  tag?: string;
}

/**
 * Local/e2e driver: with the emulators (or NOTIFY_DRIVER=log) pushes are recorded in memory instead of
 * going to FCM, which can't run without a real project. Read via GET /api/dev/notifications.
 */
const devOutbox: Array<Push & { uid: string; at: number; devices: number }> =
  ((globalThis as { __devOutbox?: Array<Push & { uid: string; at: number; devices: number }> }).__devOutbox ??= []);
export const devNotifications = () => devOutbox;
const logDriver = () => process.env.NOTIFY_DRIVER === "log" || (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_EMULATORS === "1");

async function prefs(uid: string): Promise<{ n: NotificationSettings; tz: string }> {
  const d = (await userRef(uid).get()).data();
  return { n: { ...DEFAULT_NOTIFICATION_SETTINGS, ...(d?.settings?.notifications ?? {}) }, tz: d?.timezone || "Asia/Karachi" };
}

/**
 * Sends to every registered device of the owner. Non-security pushes are skipped during quiet hours
 * (the caller leaves them unsent so the next run delivers them). Invalid tokens are pruned.
 * Returns how many devices received it, or null when held back by quiet hours.
 */
export async function pushToOwner(uid: string, push: Push, opts: { security?: boolean; now?: number } = {}): Promise<number | null> {
  if (!opts.security) {
    const { n, tz } = await prefs(uid);
    if (inQuietHours(opts.now ?? Date.now(), tz, n.quietHours)) return null;
  }
  const snap = await devicesCol(uid).get();
  const tokens = snap.docs.map((d) => ({ id: d.id, token: d.data().token as string })).filter((t) => t.token);
  if (logDriver()) {
    devOutbox.push({ ...push, uid, at: Date.now(), devices: tokens.length });
    return tokens.length;
  }
  if (!tokens.length) return 0;
  const res = await getMessaging(adminApp()).sendEachForMulticast({
    tokens: tokens.map((t) => t.token),
    // Data-only: the service worker renders it (no Firebase SDK in the SW) and handles the click.
    data: { title: push.title, body: push.body, link: push.link ?? "/", tag: push.tag ?? "" },
    webpush: { headers: { Urgency: opts.security ? "high" : "normal", TTL: String(opts.security ? 3600 : 86_400) } },
  });
  const dead = res.responses
    .map((r, i) => (!r.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error?.code ?? "") ? tokens[i]!.id : null))
    .filter((x): x is string => Boolean(x));
  await Promise.all(dead.map((id) => devicesCol(uid).doc(id).delete()));
  return res.successCount;
}
