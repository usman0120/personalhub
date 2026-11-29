import { ok, route } from "@/lib/api/server";
import { pushToOwner } from "@/lib/server/notify";

export const runtime = "nodejs";

/** Sends a test notification to every device (ignores quiet hours so it can always be checked). */
export const POST = route(
  ["idToken"],
  async (req, auth) => {
    const sent = await pushToOwner(auth.uid, { title: "PersonalHub", body: "Test notification — it works.", link: "/settings/notifications", tag: "test" }, { security: true });
    return ok(req, { sent: sent ?? 0 });
  },
  { bucket: { name: "notify-test", limit: 6 } },
);
