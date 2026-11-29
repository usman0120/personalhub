"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DEFAULT_NOTIFICATION_SETTINGS, dueReminders, type Task } from "@personalhub/shared";
import { useSettings } from "@/components/providers/HubProvider";
import { stores, updateDocument } from "@/lib/data/repos";

/**
 * Exact-time reminders while the app is open (§4.3 without an external scheduler): checks every 30 s,
 * shows a toast (and a system notification when the tab is in the background) and stamps `notifiedAt`
 * so the daily server run won't repeat it.
 */
export function ReminderTicker() {
  const settings = useSettings();
  const router = useRouter();
  const enabled = { ...DEFAULT_NOTIFICATION_SETTINGS, ...settings.notifications }.taskReminders;

  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      for (const t of dueReminders(stores.tasks.all() as Task[], Date.now()).slice(0, 5)) {
        void updateDocument("tasks", t.id, { notifiedAt: Date.now() });
        toast(`Reminder: ${t.title}`, { duration: 15_000, action: { label: "Open", onClick: () => router.push(`/tasks?task=${t.id}`) } });
        if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
          const n = new Notification("Reminder", { body: t.title, icon: "/icons/192.png", tag: `task-${t.id}` });
          n.onclick = () => {
            window.focus();
            router.push(`/tasks?task=${t.id}`);
          };
        }
      }
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [enabled, router]);
  return null;
}
