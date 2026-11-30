"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, type Timestamp } from "firebase/firestore";
import { toast } from "sonner";
import { BellRing, Pencil, Send, Smartphone, Trash2 } from "lucide-react";
import { DEFAULT_NOTIFICATION_SETTINGS, type NotificationSettings } from "@personalhub/shared";
import { useHub, useSettings } from "@/components/providers/HubProvider";
import { api, errorMessage } from "@/lib/api/client";
import { uid, updateSettings } from "@/lib/data/repos";
import { firestore } from "@/lib/firebase/client";
import { enablePushOnThisDevice, pushSupport, thisDeviceId, type PushSupport } from "@/lib/notifications";
import { relativeTime, toastError } from "@/lib/ui";
import { Button, Input, Switch } from "@/components/ui/primitives";
import { ListSkeleton } from "@/components/ui/states";
import { SectionTitle, SettingRow } from "./basic";

interface Device { id: string; name: string; platform: string; lastSeenAt: number | null }

const SUPPORT_TEXT: Record<Exclude<PushSupport, "ok">, string> = {
  unsupported: "This browser can't receive push notifications.",
  "needs-install": "On iPhone and iPad, add PersonalHub to the Home Screen (Share → Add to Home Screen), then open it from there.",
  "no-key": "Push isn't configured yet: add NEXT_PUBLIC_FIREBASE_VAPID_KEY in Vercel (Firebase console → Cloud Messaging → Web Push certificates).",
  denied: "Notifications are blocked for this site. Allow them in the browser's site settings, then try again.",
};

export function NotificationsSection() {
  const settings = useSettings();
  const { profile } = useHub();
  const n: NotificationSettings = { ...DEFAULT_NOTIFICATION_SETTINGS, ...settings.notifications };
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [support, setSupport] = useState<PushSupport>("ok");
  const [busy, setBusy] = useState<string | null>(null);
  const [mine, setMine] = useState<string | null>(null);

  useEffect(() => {
    setSupport(pushSupport());
    setMine(thisDeviceId());
    return onSnapshot(
      collection(firestore(), "users", uid(), "devices"),
      (s) => setDevices(s.docs.map((d) => ({ id: d.id, name: d.data().name, platform: d.data().platform, lastSeenAt: (d.data().lastSeenAt as Timestamp | null)?.toMillis?.() ?? null }))),
      () => setDevices([]),
    );
  }, []);

  const save = (patch: Partial<NotificationSettings>) => void updateSettings({ notifications: { ...n, ...patch } }).catch(toastError);
  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await fn();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const enabledHere = Boolean(mine && devices?.some((d) => d.id === mine));
  const tz = profile?.timezone ?? "Asia/Karachi";

  return (
    <>
      <SectionTitle title="Notifications" description="Reminders, renewals and a morning briefing on the devices you enable. Security alerts always go out." />
      <SettingRow title="This device" description={support === "ok" ? (enabledHere ? "Notifications are on for this browser." : "Ask the browser for permission and register this device.") : SUPPORT_TEXT[support]}>
        <Button size="sm" variant={enabledHere ? "outline" : "primary"} disabled={support !== "ok"} loading={busy === "enable"} onClick={() => void run("enable", async () => setMine(await enablePushOnThisDevice()), "Notifications enabled on this device")}>
          <BellRing /> {enabledHere ? "Re-register" : "Enable on this device"}
        </Button>
      </SettingRow>

      <div className="mt-6 mb-2 flex items-center justify-between">
        <h3 className="text-[13.5px] font-semibold">Devices</h3>
        <Button size="sm" variant="outline" disabled={!devices?.length} loading={busy === "test"} onClick={() => void run("test", () => api("/api/notifications/test", { body: {} }), "Test notification sent")}>
          <Send /> Send test
        </Button>
      </div>
      {devices === null ? <ListSkeleton rows={2} /> : devices.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-[13px] text-muted-foreground">No devices yet. Enable notifications on your laptop and on your phone (install the app first).</p>
      ) : (
        <ul className="divide-y rounded-lg border" aria-label="Notification devices">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-3 py-2">
              <Smartphone className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-medium">
                  {d.name}
                  {d.id === mine ? <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">This device</span> : null}
                </p>
                <p className="text-[12px] text-muted-foreground">{d.platform}{d.lastSeenAt ? ` · registered ${relativeTime(d.lastSeenAt)}` : ""}</p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`Rename ${d.name}`} onClick={() => {
                const name = window.prompt("Device name", d.name)?.trim();
                if (name && name !== d.name) void run(`r-${d.id}`, () => api(`/api/notifications/devices/${d.id}`, { method: "PATCH", body: { name } }));
              }}><Pencil /></Button>
              <Button size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Remove ${d.name}`} onClick={() => void run(`d-${d.id}`, () => api(`/api/notifications/devices/${d.id}`, { method: "DELETE" }), "Device removed")}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 mb-1 text-[13.5px] font-semibold">What notifies you</h3>
      <SettingRow title="Task reminders" description="At a task's reminder time (!remind 9am, or a due date with a time).">
        <Switch checked={n.taskReminders} label="Task reminders" onChange={(v) => save({ taskReminders: v })} />
      </SettingRow>
      <SettingRow title="Account renewals" description="7 days and 1 day before a renewal date.">
        <Switch checked={n.renewals} label="Account renewals" onChange={(v) => save({ renewals: v })} />
      </SettingRow>
      <SettingRow title="Daily briefing" description="Today's tasks, overdue items, Inbox count and upcoming renewals.">
        <Switch checked={n.briefing} label="Daily briefing" onChange={(v) => save({ briefing: v })} />
      </SettingRow>
      {n.briefing ? (
        <SettingRow title="AI summary in the briefing" description="One paragraph about what you saved yesterday and what's due. Uses one AI request a day; items in AI-off areas are left out.">
          <Switch checked={Boolean(n.aiSummary)} label="AI summary in the briefing" onChange={(v) => save({ aiSummary: v })} />
        </SettingRow>
      ) : null}
      <SettingRow title="Weekly review" description="A Sunday nudge to clear the Inbox and plan the week.">
        <Switch checked={n.weeklyReview} label="Weekly review" onChange={(v) => save({ weeklyReview: v })} />
      </SettingRow>
      <SettingRow title="Quiet hours" description="Non-security notifications wait until quiet hours end.">
        <div className="flex items-center gap-2">
          <Switch checked={Boolean(n.quietHours)} label="Quiet hours" onChange={(v) => save({ quietHours: v ? { start: "23:00", end: "07:00" } : null })} />
          {n.quietHours ? (
            <>
              <Input type="time" aria-label="Quiet hours start" defaultValue={n.quietHours.start} onBlur={(e) => e.target.value && save({ quietHours: { ...n.quietHours!, start: e.target.value } })} className="h-8 w-28" />
              <span className="text-[12px] text-muted-foreground">to</span>
              <Input type="time" aria-label="Quiet hours end" defaultValue={n.quietHours.end} onBlur={(e) => e.target.value && save({ quietHours: { ...n.quietHours!, end: e.target.value } })} className="h-8 w-28" />
            </>
          ) : null}
        </div>
      </SettingRow>
      <div className="mt-5 rounded-lg border p-3.5 text-[12.5px] text-muted-foreground">
        <p><span className="font-medium text-foreground">Schedule.</span> The briefing, renewals, weekly review and any missed reminders run once a day at 08:00 Pakistan time (Vercel Cron, free plan; your time zone is {tz}).</p>
        <p className="mt-1.5"><span className="font-medium text-foreground">Exact-time reminders: in the app.</span> While PersonalHub is open, reminders appear at their exact time. When it&apos;s closed, they arrive with the next daily run.</p>
      </div>
    </>
  );
}
