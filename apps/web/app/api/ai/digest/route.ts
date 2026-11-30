import { AiDigestInput } from "@personalhub/shared";
import { ok, readJson, route, userRef } from "@/lib/api/server";
import { loadSettings } from "@/lib/server/items";
import { aiDigest, loadDigestFacts } from "@/lib/ai/digest";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * §6.7 digest: "yesterday" for the briefing or the last 7 days for the weekly review page. Read-only;
 * items in AI-off areas never reach the model. Without AI (off, failed, over budget) it returns the
 * deterministic paragraph with `ai: false`.
 */
export const POST = route(["idToken"], async (req, auth) => {
  const { period } = await readJson(req, AiDigestInput, 1_000);
  const [settings, user] = await Promise.all([loadSettings(auth.uid), userRef(auth.uid).get()]);
  const tz: string = user.data()?.timezone || "Asia/Karachi";
  const { aiFacts } = await loadDigestFacts(auth.uid, settings, period, Date.now(), tz);
  const d = await aiDigest(auth.uid, settings, aiFacts);
  return ok(req, { ...d, itemIds: aiFacts.saved.slice(0, 25).map((s) => s.id) });
});
